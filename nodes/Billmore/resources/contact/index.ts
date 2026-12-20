import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

import {
	addressFormatOptions,
	electronicAddressField,
	forAddressFormat,
	structuredAddressFields,
} from '../../shared/address';
import { asCollection } from '../../shared/collection';
import { countryOptions } from '../../shared/countries';
import { idempotencyKeyField, withIdempotencyKey } from '../../shared/idempotency';
import { idLocator, recordUrl, type RecordPath } from '../../shared/locators';
import { contactListKeys } from '../../shared/simplify';
import { listBillmore } from '../../shared/list';
import { buildContactBody, createContactInput, updateContactInput } from './body';

const contactResource = { resource: ['contact'] };

const contactPath: RecordPath = { parameter: 'contactId', base: '/contacts', label: 'contact' };

function when(
	operation: string[],
	extra: Record<string, string[]> = {},
): INodeProperties['displayOptions'] {
	return { show: { ...contactResource, operation, ...extra } };
}

const contactTypes = [
	{ name: 'Client', value: 'client' },
	{ name: 'Other', value: 'other' },
	{ name: 'Supplier', value: 'supplier' },
];

const vatChoices = [
	{ name: 'Intra-Community Supply', value: 'intra-community-supply' },
	{ name: 'Reverse Charge', value: 'reverse-charge' },
	{ name: 'Standard', value: 'standard' },
];

export const contactOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'getAll',
	displayOptions: { show: contactResource },
	options: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a contact',
			description: 'Create a customer, supplier, or other contact',
			routing: {
				request: { method: 'POST', url: '/contacts' },
				send: { preSend: [createPreSend] },
			},
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a contact',
			description: 'Delete a contact',
			routing: {
				request: { method: 'DELETE' },
				send: { preSend: [recordUrl(contactPath)] },
				output: {
					postReceive: [
						{
							type: 'set',
							properties: { value: '={{ { "deleted": true } }}' },
						},
					],
				},
			},
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get a contact',
			description: 'Get one contact',
			routing: {
				request: { method: 'GET' },
				send: { preSend: [recordUrl(contactPath)] },
			},
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many contacts',
			description: 'List contacts',
			routing: {
				request: { method: 'GET', url: '/contacts' },
				send: { paginate: true },
				operations: { pagination: listContacts },
			},
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update a contact',
			description: 'Change a contact. Only the fields you fill in are sent.',
			routing: {
				request: { method: 'PATCH' },
				send: { preSend: [recordUrl(contactPath), updatePreSend] },
			},
		},
	],
};

const countryField: INodeProperties = {
	displayName: 'Country',
	name: 'countryCode',
	type: 'options',
	default: 'DE',
	options: countryOptions,
	description: 'Country of the address',
};

const buyerReferenceField: INodeProperties = {
	displayName: 'Buyer Reference',
	name: 'buyerReference',
	type: 'string',
	default: '',
	placeholder: 'e.g. 04011000-12345-34',
	description:
		'Buyer reference or Leitweg-ID for e-invoices to this contact. A buyer reference on the document takes its place.',
};

const defaultExportTypeField: INodeProperties = {
	displayName: 'Default Export Type',
	name: 'defaultExportType',
	type: 'options',
	default: 'pdf',
	options: [
		{ name: 'Factur-X / ZUGFeRD', value: 'factur-x' },
		{ name: 'PDF', value: 'pdf' },
		{ name: 'XRechnung', value: 'xrechnung' },
	],
	description:
		'File format of documents for this contact that are created without one, for example in BillMore. Without it, the default of the company applies. Document Create in this node always sends its own Export Type.',
};

/** Address lines of the collection, shown while the picker is on Address Lines. */
function addressLineFields(picker: string): INodeProperties[] {
	const displayOptions = forAddressFormat(picker, 'lines');
	return [
		textField('Address Line 1', 'address1', 'First address line', { displayOptions }),
		textField('Address Line 2', 'address2', 'Second address line', { displayOptions }),
		textField('Address Line 3', 'address3', 'Third address line', { displayOptions }),
	];
}

const vatRegulationField: INodeProperties = {
	displayName: 'VAT Regulation',
	name: 'vatRegulation',
	type: 'options',
	default: 'standard',
	options: vatChoices,
	description: 'VAT rule for documents created from this contact',
};

function customFieldsField(update: boolean): INodeProperties {
	return {
		displayName: 'Custom Fields',
		name: 'customFields',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Custom Field',
		default: {},
		description: update
			? 'Extra key and value pairs. If you add any, they replace the custom fields already stored on the contact.'
			: 'Extra key and value pairs',
		options: [
			{
				displayName: 'Custom Field',
				name: 'field',
				values: [
					{
						displayName: 'Key',
						name: 'key',
						type: 'string',
						default: '',
						description: 'Name of the custom field',
					},
					{
						displayName: 'Value',
						name: 'value',
						type: 'string',
						default: '',
						description: 'Value of the custom field',
					},
				],
			},
		],
	};
}

function notesField(update: boolean): INodeProperties {
	return {
		displayName: 'Notes',
		name: 'notes',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		description: update ? 'Internal notes. To remove them, use Clear Fields.' : 'Internal notes',
	};
}

export const contactFields: INodeProperties[] = [
	{
		...idLocator({
			name: 'contactId',
			displayName: 'Contact',
			description: 'The contact to use',
			searchListMethod: 'searchContacts',
		}),
		displayOptions: when(['get', 'update', 'delete']),
	},
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: when(['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 100 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: {
			show: { resource: ['contact'], operation: ['getAll'], returnAll: [false] },
		},
	},
	{
		displayName: 'Type',
		name: 'contactType',
		type: 'options',
		default: 'client',
		required: true,
		options: contactTypes,
		displayOptions: when(['create']),
		description: 'Client, supplier, or other',
	},
	textField('Name', 'name', 'Name of the contact', { required: true, displayOptions: when(['create']) }),
	{
		displayName: 'Address Format',
		name: 'addressMode',
		type: 'options',
		default: 'lines',
		displayOptions: when(['create']),
		options: addressFormatOptions,
		description:
			'Whether the address is three free lines, or street, postal code, and city. Additional Fields offers the address fields of this format.',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['create']),
		options: [
			structuredAddressFields('addressMode').addressAddition,
			...addressLineFields('addressMode'),
			buyerReferenceField,
			structuredAddressFields('addressMode').city,
			textField('Client Number', 'clientNumber', 'Your own number for this contact. It must be unique.', {
				placeholder: 'e.g. 10042',
			}),
			textField('Contact Person', 'contactPerson', 'Person to reach at this contact'),
			countryField,
			textField('Creditor Number', 'creditorNumber', 'Number used when this contact is a supplier'),
			customFieldsField(false),
			textField('Debtor Number', 'debtorNumber', 'Number used when this contact is a customer'),
			defaultExportTypeField,
			electronicAddressField,
			textField('Email', 'email', 'Email address', { placeholder: 'e.g. name@company.com' }),
			textField('IBAN', 'iban', 'Bank account IBAN'),
			idempotencyKeyField,
			textField('Name Line 2', 'name2', 'Second name line, for example a department'),
			notesField(false),
			textField('Phone', 'phone', 'Phone number', { placeholder: 'e.g. +49 170 123456' }),
			structuredAddressFields('addressMode').zip,
			structuredAddressFields('addressMode').street,
			textField('Tax Number', 'taxNumber', 'Tax number or VAT ID'),
			vatRegulationField,
		],
	},
	{
		displayName: 'Address Format',
		name: 'updateAddressMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Address Lines', value: 'lines' },
			{ name: 'Keep Current Address', value: 'keep' },
			{ name: 'Structured', value: 'structured' },
		],
		description:
			'Keep the address as it is, or set it as three free lines or as street, postal code, and city. Update Fields offers the address fields of the chosen format. The contact is switched to that format.',
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['update']),
		options: [
			structuredAddressFields('updateAddressMode').addressAddition,
			...addressLineFields('updateAddressMode'),
			buyerReferenceField,
			structuredAddressFields('updateAddressMode').city,
			{
				displayName: 'Clear Fields',
				name: 'clearFields',
				type: 'multiOptions',
				default: [],
				options: [
					{ name: 'Address Addition', value: 'addressAddition' },
					{ name: 'Address Line 1', value: 'address1' },
					{ name: 'Address Line 2', value: 'address2' },
					{ name: 'Address Line 3', value: 'address3' },
					{ name: 'Buyer Reference', value: 'buyerReference' },
					{ name: 'City', value: 'city' },
					{ name: 'Client Number', value: 'clientNumber' },
					{ name: 'Contact Person', value: 'contactPerson' },
					{ name: 'Country', value: 'countryCode' },
					{ name: 'Creditor Number', value: 'creditorNumber' },
					{ name: 'Custom Fields', value: 'customFields' },
					{ name: 'Debtor Number', value: 'debtorNumber' },
					{ name: 'Default Export Type', value: 'defaultExportType' },
					{ name: 'Electronic Address', value: 'electronicAddress' },
					{ name: 'Email', value: 'email' },
					{ name: 'IBAN', value: 'iban' },
					{ name: 'Name Line 2', value: 'name2' },
					{ name: 'Notes', value: 'notes' },
					{ name: 'Phone', value: 'phone' },
					{ name: 'Postal Code', value: 'zip' },
					{ name: 'Street', value: 'street' },
					{ name: 'Tax Number', value: 'taxNumber' },
					{ name: 'VAT Regulation', value: 'vatRegulation' },
				],
				description:
					'Fields to empty on the contact. A value set in Update Fields for the same field is ignored. The name and the type stay. This works for every address field, whatever Address Format is set to.',
			},
			textField('Client Number', 'clientNumber', 'Your own number for this contact. It must be unique.', {
				placeholder: 'e.g. 10042',
			}),
			textField('Contact Person', 'contactPerson', 'Person to reach at this contact'),
			countryField,
			textField('Creditor Number', 'creditorNumber', 'Number used when this contact is a supplier'),
			customFieldsField(true),
			textField('Debtor Number', 'debtorNumber', 'Number used when this contact is a customer'),
			defaultExportTypeField,
			electronicAddressField,
			textField('Email', 'email', 'Email address', { placeholder: 'e.g. name@company.com' }),
			textField('IBAN', 'iban', 'Bank account IBAN'),
			textField('Name', 'name', 'New name of the contact'),
			textField('Name Line 2', 'name2', 'Second name line, for example a department'),
			notesField(true),
			textField('Phone', 'phone', 'Phone number', { placeholder: 'e.g. +49 170 123456' }),
			structuredAddressFields('updateAddressMode').zip,
			structuredAddressFields('updateAddressMode').street,
			textField('Tax Number', 'taxNumber', 'Tax number or VAT ID'),
			{
				displayName: 'Type',
				name: 'type',
				type: 'options',
				default: 'client',
				options: contactTypes,
				description: 'Client, supplier, or other',
			},
			vatRegulationField,
		],
	},
];

function textField(
	displayName: string,
	name: string,
	description: string,
	extra: Partial<INodeProperties> = {},
): INodeProperties {
	return {
		displayName,
		name,
		type: 'string',
		default: '',
		description,
		...extra,
	};
}

async function createPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const additionalFields = asCollection(this.getNodeParameter('additionalFields', {}));
	const input = createContactInput(
		{
			type: this.getNodeParameter('contactType', '') as string,
			name: this.getNodeParameter('name', '') as string,
			addressMode: this.getNodeParameter('addressMode', 'lines') as string,
		},
		additionalFields,
	);
	const body = buildContactBody(input);
	if (!body.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the contact name');
	}
	requestOptions.body = body;
	return withIdempotencyKey(requestOptions, additionalFields.idempotencyKey);
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const input = updateContactInput(asCollection(this.getNodeParameter('updateFields', {})), {
		addressMode: this.getNodeParameter('updateAddressMode', 'keep') as string,
	});
	requestOptions.body = buildContactBody(input);
	return requestOptions;
}

async function listContacts(this: IExecuteSingleFunctions) {
	return listBillmore.call(this, '/contacts', {}, contactListKeys);
}
