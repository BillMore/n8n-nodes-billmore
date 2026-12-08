import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
	type INodePropertyOptions,
} from 'n8n-workflow';

import { countryOptions } from '../../shared/countries';
import { idLocator, recordUrl, type RecordPath } from '../../shared/locators';
import { contactListKeys } from '../../shared/simplify';
import { listBillmore } from '../../shared/list';
import { buildContactBody, type ContactInput } from './body';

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

function withEmpty(label: string, options: INodePropertyOptions[]): INodePropertyOptions[] {
	return [{ name: label, value: '' }, ...options].sort((a, b) => a.name.localeCompare(b.name));
}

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
		options: contactTypes,
		displayOptions: when(['create']),
		description: 'Client, supplier, or other',
	},
	{
		displayName: 'Type',
		name: 'updateContactType',
		type: 'options',
		default: '',
		options: withEmpty('Keep Current', contactTypes),
		displayOptions: when(['update']),
		description: 'Leave this on keep current to leave the stored type unchanged',
	},
	textField('Name', 'name', 'Name of the contact', { required: true, displayOptions: when(['create']) }),
	textField('Name', 'updateContactName', 'New name. Leave empty to keep the current name.', {
		displayOptions: when(['update']),
	}),
	textField('Name Line 2', 'name2', 'Second name line, for example a department'),
	textField('Client Number', 'clientNumber', 'Your own number for this contact. It must be unique.', {
		placeholder: 'e.g. 10042',
	}),
	textField('Address Line 1', 'address1', 'First address line'),
	textField('Address Line 2', 'address2', 'Second address line'),
	textField('Address Line 3', 'address3', 'Third address line'),
	{
		displayName: 'Country',
		name: 'contactCountryCode',
		type: 'options',
		default: '',
		options: withEmpty('No Country', countryOptions),
		displayOptions: when(['create']),
		description: 'Country of the address. Leave this on no country to skip it.',
	},
	{
		displayName: 'Country',
		name: 'updateContactCountryCode',
		type: 'options',
		default: '',
		options: withEmpty('Keep Current', countryOptions),
		displayOptions: when(['update']),
		description: 'Leave this on keep current to leave the stored country unchanged',
	},
	textField('Contact Person', 'contactPerson', 'Person to reach at this contact'),
	textField('Email', 'email', 'Email address', { placeholder: 'e.g. name@company.com' }),
	textField('Phone', 'phone', 'Phone number', { placeholder: 'e.g. +49 170 123456' }),
	textField('Tax Number', 'taxNumber', 'Tax number or VAT ID'),
	textField('IBAN', 'iban', 'Bank account IBAN'),
	textField('Creditor Number', 'creditorNumber', 'Number used when this contact is a supplier'),
	textField('Debtor Number', 'debtorNumber', 'Number used when this contact is a customer'),
	{
		displayName: 'VAT Regulation',
		name: 'contactVatRegulation',
		type: 'options',
		default: '',
		options: withEmpty('No VAT Rule', vatChoices),
		displayOptions: when(['create']),
		description: 'VAT rule for documents created from this contact',
	},
	{
		displayName: 'VAT Regulation',
		name: 'updateContactVatRegulation',
		type: 'options',
		default: '',
		options: withEmpty('Keep Current', vatChoices),
		displayOptions: when(['update']),
		description: 'Leave this on keep current to leave the stored VAT rule unchanged',
	},
	{
		displayName: 'Notes',
		name: 'contactNotes',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: when(['create', 'update']),
		description: 'Internal notes. Leave empty on update to keep the current notes. To remove them, use Clear Fields.',
	},
	{
		displayName: 'Custom Fields',
		name: 'customFields',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Custom Field',
		default: {},
		displayOptions: when(['create', 'update']),
		description:
			'Extra key and value pairs. If you add any, they replace the custom fields already stored on the contact.',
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
	},
	{
		displayName: 'Clear Fields',
		name: 'clearFields',
		type: 'multiOptions',
		default: [],
		displayOptions: when(['update']),
		options: [
			{ name: 'Address Line 1', value: 'address1' },
			{ name: 'Address Line 2', value: 'address2' },
			{ name: 'Address Line 3', value: 'address3' },
			{ name: 'Client Number', value: 'clientNumber' },
			{ name: 'Contact Person', value: 'contactPerson' },
			{ name: 'Country', value: 'countryCode' },
			{ name: 'Creditor Number', value: 'creditorNumber' },
			{ name: 'Custom Fields', value: 'customFields' },
			{ name: 'Debtor Number', value: 'debtorNumber' },
			{ name: 'Email', value: 'email' },
			{ name: 'IBAN', value: 'iban' },
			{ name: 'Name Line 2', value: 'name2' },
			{ name: 'Notes', value: 'notes' },
			{ name: 'Phone', value: 'phone' },
			{ name: 'Tax Number', value: 'taxNumber' },
			{ name: 'VAT Regulation', value: 'vatRegulation' },
		],
		description:
			'Fields to empty on the contact. A value entered above for the same field is ignored. The name and the type stay.',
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
		displayOptions: when(['create', 'update']),
		description,
		...extra,
	};
}

function contactInput(context: IExecuteSingleFunctions, update: boolean): ContactInput {
	return {
		type: context.getNodeParameter(update ? 'updateContactType' : 'contactType', '') as string,
		name: context.getNodeParameter(update ? 'updateContactName' : 'name', '') as string,
		name2: context.getNodeParameter('name2', '') as string,
		clientNumber: context.getNodeParameter('clientNumber', '') as string,
		address1: context.getNodeParameter('address1', '') as string,
		address2: context.getNodeParameter('address2', '') as string,
		address3: context.getNodeParameter('address3', '') as string,
		countryCode: context.getNodeParameter(
			update ? 'updateContactCountryCode' : 'contactCountryCode',
			'',
		) as string,
		contactPerson: context.getNodeParameter('contactPerson', '') as string,
		email: context.getNodeParameter('email', '') as string,
		phone: context.getNodeParameter('phone', '') as string,
		taxNumber: context.getNodeParameter('taxNumber', '') as string,
		iban: context.getNodeParameter('iban', '') as string,
		creditorNumber: context.getNodeParameter('creditorNumber', '') as string,
		debtorNumber: context.getNodeParameter('debtorNumber', '') as string,
		vatRegulation: context.getNodeParameter(
			update ? 'updateContactVatRegulation' : 'contactVatRegulation',
			'',
		) as string,
		notes: context.getNodeParameter('contactNotes', '') as string,
		customFields: context.getNodeParameter('customFields', {}),
		clearFields: update ? (context.getNodeParameter('clearFields', []) as string[]) : undefined,
	};
}

async function createPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const body = buildContactBody(contactInput(this, false));
	if (!body.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the contact name');
	}
	requestOptions.body = body;
	return requestOptions;
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	requestOptions.body = buildContactBody(contactInput(this, true));
	return requestOptions;
}

async function listContacts(this: IExecuteSingleFunctions) {
	return listBillmore.call(this, '/contacts', {}, contactListKeys);
}
