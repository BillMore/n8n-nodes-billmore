import {
	NodeOperationError,
	type IDataObject,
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
import { downloadBillmoreFile } from '../../shared/binary';
import { asCollection } from '../../shared/collection';
import { BASE_URL } from '../../shared/constants';
import { countryOptions } from '../../shared/countries';
import { idempotencyKeyField, withIdempotencyKey } from '../../shared/idempotency';
import { listBillmore } from '../../shared/list';
import { idLocator, recordPath, recordUrl, type RecordPath } from '../../shared/locators';
import { documentListKeys, simplifyItem } from '../../shared/simplify';
import {
	buildCreateDocumentBody,
	buildUpdateDocumentBody,
	cancelDocumentBody,
	createDocumentInput,
	documentListQuery,
	updateDocumentInput,
} from './body';

const documentResource = { resource: ['document'] };

function documentPath(suffix?: string): RecordPath {
	return { parameter: 'documentId', base: '/documents', label: 'document', suffix };
}

function when(
	operation: string[],
	extra: Record<string, string[]> = {},
): INodeProperties['displayOptions'] {
	return { show: { ...documentResource, operation, ...extra } };
}

const documentTypes = [
	{ name: 'Delivery Note', value: 'delivery-note' },
	{ name: 'Estimate', value: 'estimate' },
	{ name: 'Invoice', value: 'invoice' },
	{ name: 'Order Confirmation', value: 'order-confirmation' },
	{ name: 'Purchase Order', value: 'purchase-order' },
];

const exportTypes = [
	{ name: 'Factur-X / ZUGFeRD', value: 'factur-x' },
	{ name: 'PDF', value: 'pdf' },
	{ name: 'XRechnung', value: 'xrechnung' },
];

const serviceDateTypes = [
	{ name: 'Delivery Date', value: 'delivery-date' },
	{ name: 'Service Date', value: 'service-date' },
	{ name: 'Service Period', value: 'service-period' },
];

const buyerReferenceField: INodeProperties = {
	displayName: 'Buyer Reference',
	name: 'buyerReference',
	type: 'string',
	default: '',
	placeholder: 'e.g. 04011000-12345-34',
	description: 'Buyer reference or Leitweg-ID for the e-invoice',
};

const orderReferenceField: INodeProperties = {
	displayName: 'Order Reference',
	name: 'orderReference',
	type: 'string',
	default: '',
	placeholder: 'e.g. PO-2026-4711',
	description: 'Purchase order reference of the buyer',
};

const finalizeField: INodeProperties = {
	displayName: 'Finalize',
	name: 'finalized',
	type: 'boolean',
	default: false,
	description: 'Whether to finalize the document so its content can no longer change',
};

const dateField: INodeProperties = {
	displayName: 'Date',
	name: 'date',
	type: 'dateTime',
	default: '',
	description: 'New document date',
};

function discountRateField(update: boolean): INodeProperties {
	return {
		displayName: 'Discount Rate',
		name: 'discountRate',
		type: 'number',
		default: 0,
		typeOptions: { minValue: 0, maxValue: 100 },
		description: update
			? 'Percentage discount from 0 to 100. Zero is not sent. To remove the discount, use Clear Fields.'
			: 'Percentage discount from 0 to 100. Zero means no discount.',
	};
}

function dueDateField(update: boolean): INodeProperties {
	if (update) {
		return {
			displayName: 'Due Date',
			name: 'dueDate',
			type: 'dateTime',
			default: '',
			description: 'Payment due date. Invoices only. To apply the payment term again, use Clear Fields.',
		};
	}
	return {
		displayName: 'Due Date',
		name: 'dueDate',
		type: 'dateTime',
		default: '',
		displayOptions: { show: { '/type': ['invoice'] } },
		description: 'Payment due date. Without it, BillMore uses the payment term.',
	};
}

function introductionField(update: boolean): INodeProperties {
	return {
		displayName: 'Introduction',
		name: 'introduction',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		description: update
			? 'Text above the line items. To remove it, use Clear Fields.'
			: 'Text above the line items',
	};
}

function notesField(update: boolean): INodeProperties {
	return {
		displayName: 'Notes',
		name: 'notes',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		description: update
			? 'Text below the line items. To remove it, use Clear Fields.'
			: 'Text below the line items',
	};
}

function languageField(update: boolean): INodeProperties {
	return {
		displayName: 'Language',
		name: 'language',
		type: 'options',
		default: 'de',
		options: [
			{ name: 'English', value: 'en' },
			{ name: 'German', value: 'de' },
		],
		description: update
			? 'Language of the PDF labels'
			: 'Language of the PDF labels. Without it, the company setting applies.',
	};
}

function priceLayoutField(update: boolean): INodeProperties {
	return {
		displayName: 'Price Layout',
		name: 'priceLayout',
		type: 'options',
		default: 'net',
		options: [
			{ name: 'Gross', value: 'gross' },
			{ name: 'Net', value: 'net' },
		],
		description: update
			? 'How prices are shown'
			: 'How prices are shown. Without it, the company setting applies.',
	};
}

function vatRegulationField(update: boolean): INodeProperties {
	return {
		displayName: 'VAT Regulation',
		name: 'vatRegulation',
		type: 'options',
		default: 'standard',
		options: [
			{ name: 'Intra-Community Supply', value: 'intra-community-supply' },
			{ name: 'Reverse Charge', value: 'reverse-charge' },
			{ name: 'Standard', value: 'standard' },
		],
		description: update
			? 'Tax rule for this document'
			: 'Tax rule for this document. Without it, the company setting applies.',
	};
}

function lineValues(): INodeProperties[] {
	return [
		{
			displayName: 'Line Type',
			name: 'lineType',
			type: 'options',
			default: 'item',
			options: [
				{ name: 'Priced Line', value: 'item' },
				{ name: 'Text Line', value: 'text' },
			],
		},
		{
			displayName: 'Title',
			name: 'title',
			type: 'string',
			default: '',
			required: true,
			description: 'Item name, or the plain text of a text block',
		},
		{
			displayName: 'Item Description',
			name: 'title2',
			type: 'string',
			default: '',
			displayOptions: { show: { lineType: ['item'] } },
			description: 'Second line under the item name',
		},
		{
			displayName: 'Quantity',
			name: 'quantity',
			type: 'number',
			default: 1,
			displayOptions: { show: { lineType: ['item'] } },
			description: 'How many units',
		},
		{
			displayName: 'VAT Rate',
			name: 'vatRate',
			type: 'number',
			default: 19,
			displayOptions: { show: { lineType: ['item'] } },
			description: 'VAT percentage, for example 19',
		},
		{
			displayName: 'Price',
			name: 'priceMode',
			type: 'options',
			default: 'net',
			displayOptions: { show: { lineType: ['item'] } },
			options: [
				{ name: 'Net Price', value: 'net' },
				{ name: 'Gross Price', value: 'gross' },
			],
			description: 'Send either the net price or the gross price',
		},
		{
			displayName: 'Net Unit Price',
			name: 'netPrice',
			type: 'number',
			default: 0,
			displayOptions: { show: { lineType: ['item'], priceMode: ['net'] } },
			description: 'Price of one unit without VAT',
		},
		{
			displayName: 'Gross Unit Price',
			name: 'grossPrice',
			type: 'number',
			default: 0,
			displayOptions: { show: { lineType: ['item'], priceMode: ['gross'] } },
			description: 'Price of one unit including VAT',
		},
		{
			displayName: 'Unit',
			name: 'unit',
			type: 'string',
			default: '',
			placeholder: 'e.g. h',
			displayOptions: { show: { lineType: ['item'] } },
			description: 'Unit of the quantity, for example h or pcs',
		},
		{
			displayName: 'Text Style',
			name: 'style',
			type: 'options',
			default: 'n',
			displayOptions: { show: { lineType: ['text'] } },
			options: [
				{ name: 'Bold', value: 'b' },
				{ name: 'Bold Italic', value: 'bi' },
				{ name: 'Italic', value: 'i' },
				{ name: 'Normal', value: 'n' },
			],
			description: 'Style of the whole text block',
		},
		{
			displayName: 'Text Runs',
			name: 'runs',
			type: 'fixedCollection',
			typeOptions: { multipleValues: true },
			placeholder: 'Add Text Run',
			default: {},
			displayOptions: { show: { lineType: ['text'] } },
			description: 'Bold or italic parts. When set, they replace the text above.',
			options: [
				{
					displayName: 'Text Run',
					name: 'run',
					values: [
						{
							displayName: 'Text',
							name: 'text',
							type: 'string',
							default: '',
							description: 'Text of this part',
						},
						{
							displayName: 'Bold',
							name: 'bold',
							type: 'boolean',
							default: false,
							description: 'Whether this part is bold',
						},
						{
							displayName: 'Italic',
							name: 'italic',
							type: 'boolean',
							default: false,
							description: 'Whether this part is italic',
						},
					],
				},
			],
		},
	];
}

function linesField(
	name: string,
	required: boolean,
	displayOptions?: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName: 'Lines',
		name,
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Line',
		default: {},
		...(required ? { required } : {}),
		description: required
			? 'Priced lines and optional text blocks. At least one priced line is required.'
			: 'Replaces every line on the document',
		...(displayOptions ? { displayOptions } : {}),
		options: [
			{
				displayName: 'Line',
				name: 'line',
				values: lineValues(),
			},
		],
	};
}

/** Picker for the address format of a client typed into the document. Shown with Client Details. */
function clientAddressFormat(name: string, displayOptions: INodeProperties['displayOptions']): INodeProperties {
	return {
		displayName: 'Client Address Format',
		name,
		type: 'options',
		default: 'lines',
		displayOptions,
		options: addressFormatOptions,
		description:
			'Whether the client address is three free lines, or street, postal code, and city. Client Details offers the address fields of this format.',
	};
}

/** `addressPicker` is the name of the Client Address Format picker that belongs to this collection. */
function clientDetails(
	name: string,
	addressPicker: string,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	const lines = forAddressFormat(addressPicker, 'lines');
	const structured = structuredAddressFields(addressPicker);
	return {
		displayName: 'Client Details',
		name,
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		description: 'Stored on the document only. No contact is created.',
		displayOptions,
		options: [
			structured.addressAddition,
			{
				displayName: 'Address Line 1',
				name: 'address1',
				type: 'string',
				default: '',
				description: 'First line of the address',
				displayOptions: lines,
			},
			{
				displayName: 'Address Line 2',
				name: 'address2',
				type: 'string',
				default: '',
				description: 'Often the postcode and city, for example 10115 Berlin',
				displayOptions: lines,
			},
			{
				displayName: 'Address Line 3',
				name: 'address3',
				type: 'string',
				default: '',
				description: 'Third line of the address',
				displayOptions: lines,
			},
			{
				displayName: 'Buyer Reference',
				name: 'buyerReference',
				type: 'string',
				default: '',
				placeholder: 'e.g. 04011000-12345-34',
				description:
					'Buyer reference or Leitweg-ID of this client for the e-invoice. The Buyer Reference of the document takes its place.',
			},
			structured.city,
			{
				displayName: 'Client Number',
				name: 'clientNumber',
				type: 'string',
				default: '',
				description: 'Your number for this client. Required for XRechnung.',
			},
			{
				displayName: 'Contact Person',
				name: 'contactPerson',
				type: 'string',
				default: '',
				description: 'Person to contact at this client',
			},
			{
				displayName: 'Country',
				name: 'countryCode',
				type: 'options',
				default: 'DE',
				options: countryOptions,
				description: 'Country of the client address',
			},
			electronicAddressField,
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
				description: 'Required for XRechnung',
			},
			{
				displayName: 'Name',
				name: 'name',
				type: 'string',
				default: '',
				description: 'Client name',
			},
			{
				displayName: 'Name Line 2',
				name: 'name2',
				type: 'string',
				default: '',
				description: 'Second name line, for example a department',
			},
			{
				displayName: 'Notes',
				name: 'notes',
				type: 'string',
				default: '',
				description: 'Notes stored on the client snapshot',
			},
			{
				displayName: 'Phone',
				name: 'phone',
				type: 'string',
				default: '',
				description: 'Phone number of the client',
			},
			structured.zip,
			structured.street,
			{
				displayName: 'Tax Number',
				name: 'taxNumber',
				type: 'string',
				default: '',
				description: 'VAT ID of the client. Required for reverse charge.',
			},
		],
	};
}

const statusFlag = [
	{ name: 'Any', value: '' },
	{ name: 'No', value: 'false' },
	{ name: 'Yes', value: 'true' },
];

export const documentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'getAll',
	displayOptions: { show: documentResource },
	options: [
		{
			name: 'Cancel',
			value: 'cancel',
			action: 'Cancel a document',
			description: 'Cancel a finalized invoice and create the cancellation file',
			routing: {
				request: { method: 'POST' },
				send: { preSend: [recordUrl(documentPath('/cancel')), cancelPreSend] },
			},
		},
		{
			name: 'Create',
			value: 'create',
			action: 'Create a document',
			description: 'Create a document and generate its file',
			routing: {
				request: {
					method: 'POST',
					url: '/documents',
				},
				send: {
					preSend: [createPreSend],
				},
			},
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a document',
			description: 'Delete a document that is not finalized',
			routing: {
				request: { method: 'DELETE' },
				send: { preSend: [recordUrl(documentPath())] },
				output: {
					postReceive: [
						{
							type: 'set',
							properties: {
								value: '={{ { "deleted": true } }}',
							},
						},
					],
				},
			},
		},
		{
			name: 'Download Cancellation File',
			value: 'downloadCancellation',
			action: 'Download a cancellation file',
			description: 'Download the cancellation PDF or XML of a cancelled invoice',
			routing: {
				request: { method: 'GET' },
				send: { paginate: true },
				operations: { pagination: downloadCancellationFile },
			},
		},
		{
			name: 'Download File',
			value: 'download',
			action: 'Download a document file',
			description: 'Download the document PDF or XRechnung XML',
			routing: {
				request: { method: 'GET' },
				send: { paginate: true },
				operations: { pagination: downloadDocumentFile },
			},
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get a document',
			description: 'Get one document with its lines and totals',
			routing: {
				request: { method: 'GET' },
				send: { preSend: [recordUrl(documentPath())] },
			},
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many documents',
			description: 'List documents, optionally filtered',
			routing: {
				request: {
					method: 'GET',
					url: '/documents',
				},
				send: { paginate: true },
				operations: { pagination: listDocuments },
			},
		},
		{
			name: 'Send',
			value: 'send',
			action: 'Send a document',
			description: 'Email the document file to a recipient',
			routing: {
				request: { method: 'POST' },
				send: { preSend: [recordUrl(documentPath('/send'))] },
			},
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update a document',
			description: 'Change a document. Only the fields you fill in are sent.',
			routing: {
				request: { method: 'PATCH' },
				send: {
					preSend: [recordUrl(documentPath()), updatePreSend],
				},
			},
		},
	],
};

export const documentFields: INodeProperties[] = [
	{
		...idLocator({
			name: 'documentId',
			displayName: 'Document',
			description: 'The document to use',
			searchListMethod: 'searchDocuments',
		}),
		displayOptions: when([
			'get',
			'update',
			'delete',
			'send',
			'cancel',
			'download',
			'downloadCancellation',
		]),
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
			show: {
				resource: ['document'],
				operation: ['getAll'],
				returnAll: [false],
			},
		},
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: when(['getAll']),
		options: [
			{
				displayName: 'Cancelled',
				name: 'cancelled',
				type: 'options',
				default: '',
				options: statusFlag,
				description: 'Filter by the cancelled flag',
			},
			{
				displayName: 'Contact',
				name: 'clientId',
				type: 'resourceLocator',
				default: { mode: 'list', value: '' },
				description: 'Only documents created from this contact',
				modes: idLocator({
					name: 'clientId',
					displayName: 'Contact',
					description: 'Only documents created from this contact',
					searchListMethod: 'searchContacts',
					required: false,
				}).modes,
			},
			{
				displayName: 'Document Type',
				name: 'type',
				type: 'options',
				default: '',
				options: [{ name: 'Any', value: '' }, ...documentTypes],
				description: 'Filter by document type',
			},
			{
				displayName: 'Due Before',
				name: 'dueBefore',
				type: 'dateTime',
				default: '',
				description:
					'Due date before this day. Together with Paid set to No, this lists overdue invoices. Documents without a due date are left out.',
			},
			{
				displayName: 'Finalized',
				name: 'finalized',
				type: 'options',
				default: '',
				options: statusFlag,
				description: 'Filter by the finalized flag',
			},
			{
				displayName: 'From Date',
				name: 'from',
				type: 'dateTime',
				default: '',
				description: 'Document date on or after this day',
			},
			{
				displayName: 'Paid',
				name: 'paid',
				type: 'options',
				default: '',
				options: statusFlag,
				description: 'Filter by the paid flag',
			},
			{
				displayName: 'Paid From Date',
				name: 'paidFrom',
				type: 'dateTime',
				default: '',
				description:
					'Paid in full on or after this day. Partly paid invoices have no paid date and are left out.',
			},
			{
				displayName: 'Paid To Date',
				name: 'paidTo',
				type: 'dateTime',
				default: '',
				description:
					'Paid in full on or before this day. Partly paid invoices have no paid date and are left out.',
			},
			{
				displayName: 'Sent',
				name: 'sent',
				type: 'options',
				default: '',
				options: statusFlag,
				description: 'Filter by the sent flag',
			},
			{
				displayName: 'Sort',
				name: 'sort',
				type: 'options',
				default: '-createdAt',
				options: [
					{ name: 'Created, Newest First', value: '-createdAt' },
					{ name: 'Created, Oldest First', value: 'createdAt' },
					{ name: 'Document Date, Newest First', value: '-date,-createdAt' },
					{ name: 'Document Date, Oldest First', value: 'date,createdAt' },
				],
				description: 'Order of the list. The default is newest created first.',
			},
			{
				displayName: 'To Date',
				name: 'to',
				type: 'dateTime',
				default: '',
				description: 'Document date on or before this day',
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: when(['getAll']),
		options: [
			{
				displayName: 'Include Amounts',
				name: 'includeAmounts',
				type: 'boolean',
				default: false,
				description:
					'Whether to add the net and VAT amount to every document. Without it the list has only the total amount.',
			},
		],
	},
	{
		displayName: 'Document Type',
		name: 'type',
		type: 'options',
		default: 'invoice',
		required: true,
		options: documentTypes,
		displayOptions: when(['create']),
		description: 'Kind of document to create',
	},
	{
		displayName: 'Document Date',
		name: 'dateMode',
		type: 'options',
		default: 'today',
		displayOptions: when(['create']),
		options: [
			{ name: 'Today', value: 'today' },
			{ name: 'Set Date', value: 'set' },
		],
		description: 'Date printed on the document. Today is the day the document is created.',
	},
	{
		displayName: 'Date',
		name: 'documentDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['create'], { dateMode: ['set'] }),
		description: 'Document date',
	},
	{
		displayName: 'Service Date',
		name: 'createServiceDateMode',
		type: 'options',
		default: 'none',
		displayOptions: when(['create'], { type: ['invoice'] }),
		options: [
			{ name: 'No Service Date', value: 'none' },
			{ name: 'Set Service Date', value: 'set' },
		],
		description: 'Service or delivery date of the invoice',
	},
	{
		displayName: 'Service Date',
		name: 'serviceDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['create'], { type: ['invoice'], createServiceDateMode: ['set'] }),
		description: 'Service or delivery date',
	},
	{
		displayName: 'Service Date Type',
		name: 'serviceDateType',
		type: 'options',
		default: 'service-date',
		required: true,
		displayOptions: when(['create'], { type: ['invoice'], createServiceDateMode: ['set'] }),
		options: serviceDateTypes,
		description: 'Label used for the service date on the invoice',
	},
	{
		displayName: 'Service Date End',
		name: 'serviceDateEnd',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['create'], {
			type: ['invoice'],
			createServiceDateMode: ['set'],
			serviceDateType: ['service-period'],
		}),
		description: 'End of the service period',
	},
	{
		displayName: 'Export Type',
		name: 'exportType',
		type: 'options',
		default: 'pdf',
		required: true,
		displayOptions: when(['create']),
		options: exportTypes,
		description: 'File that BillMore generates. PDF skips e-invoice checks.',
	},
	{
		displayName: 'Client',
		name: 'clientMode',
		type: 'options',
		default: 'none',
		displayOptions: when(['create']),
		options: [
			{ name: 'Enter Client Details', value: 'inline' },
			{ name: 'Existing Contact', value: 'existing' },
			{ name: 'No Client', value: 'none' },
		],
		description: 'Where the client on the document comes from',
	},
	{
		...idLocator({
			name: 'clientId',
			displayName: 'Contact',
			description: 'Contact copied onto the document',
			searchListMethod: 'searchContacts',
		}),
		displayOptions: when(['create'], { clientMode: ['existing'] }),
	},
	clientAddressFormat('clientAddressMode', when(['create'], { clientMode: ['inline'] })),
	clientDetails('client', 'clientAddressMode', when(['create'], { clientMode: ['inline'] })),
	linesField('lines', true, when(['create'])),
	{
		displayName: 'Paid Status',
		name: 'paidMode',
		type: 'options',
		default: 'unpaid',
		displayOptions: when(['create']),
		options: [
			{ name: 'Not Paid', value: 'unpaid' },
			{ name: 'Paid', value: 'paid' },
		],
		description: 'Create the document as paid or not paid',
	},
	{
		displayName: 'Paid Date',
		name: 'paidDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['create'], { paidMode: ['paid'] }),
		description: 'Date of the payment. Leave empty to use today.',
	},
	{
		displayName: 'Paid Notes',
		name: 'paidNotes',
		type: 'string',
		default: '',
		displayOptions: when(['create'], { paidMode: ['paid'] }),
		description: 'Note stored with the payment',
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['create']),
		options: [
			buyerReferenceField,
			discountRateField(false),
			{
				displayName: 'Document Number',
				name: 'number',
				type: 'string',
				default: '',
				placeholder: 'e.g. RE-2026-0042',
				description: 'Without it, BillMore assigns the next number',
			},
			dueDateField(false),
			finalizeField,
			idempotencyKeyField,
			introductionField(false),
			languageField(false),
			notesField(false),
			orderReferenceField,
			priceLayoutField(false),
			vatRegulationField(false),
		],
	},
	{
		displayName: 'Service Date',
		name: 'serviceDateMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Keep Current Service Date', value: 'keep' },
			{ name: 'Remove Service Date', value: 'remove' },
			{ name: 'Set Service Date', value: 'set' },
		],
		description: 'Invoices only. Keep, replace, or clear the service date as one group.',
	},
	{
		displayName: 'Service Date',
		name: 'updateServiceDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['update'], { serviceDateMode: ['set'] }),
		description: 'New service or delivery date',
	},
	{
		displayName: 'Service Date Type',
		name: 'updateServiceDateType',
		type: 'options',
		default: 'service-date',
		required: true,
		displayOptions: when(['update'], { serviceDateMode: ['set'] }),
		options: serviceDateTypes,
		description: 'Label used for the service date on the invoice',
	},
	{
		displayName: 'Service Date End',
		name: 'updateServiceDateEnd',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['update'], {
			serviceDateMode: ['set'],
			updateServiceDateType: ['service-period'],
		}),
		description: 'End of the service period',
	},
	{
		displayName: 'Client',
		name: 'updateClientMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Enter Client Details', value: 'inline' },
			{ name: 'Keep Current Client', value: 'keep' },
			{ name: 'Remove Client', value: 'remove' },
			{ name: 'Replace with Existing Contact', value: 'existing' },
		],
		description: 'Keep, replace, or remove the client. Only one of these is sent.',
	},
	{
		...idLocator({
			name: 'updateClientId',
			displayName: 'Contact',
			description: 'Contact copied onto the document',
			searchListMethod: 'searchContacts',
		}),
		displayOptions: when(['update'], { updateClientMode: ['existing'] }),
	},
	clientAddressFormat('updateClientAddressMode', when(['update'], { updateClientMode: ['inline'] })),
	clientDetails('updateClient', 'updateClientAddressMode', when(['update'], { updateClientMode: ['inline'] })),
	{
		displayName: 'Paid Status',
		name: 'updatePaidMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Keep Current Status', value: 'keep' },
			{ name: 'Mark as Not Paid', value: 'unpaid' },
			{ name: 'Mark as Paid', value: 'paid' },
		],
		description: 'Keep, set, or clear the paid status',
	},
	{
		displayName: 'Paid Date',
		name: 'updatePaidDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['update'], { updatePaidMode: ['paid'] }),
		description: 'Date of the payment. Leave empty to use today.',
	},
	{
		displayName: 'Paid Notes',
		name: 'updatePaidNotes',
		type: 'string',
		default: '',
		displayOptions: when(['update'], { updatePaidMode: ['paid'] }),
		description: 'Note stored with the payment',
	},
	{
		displayName: 'Sent Status',
		name: 'sentMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Keep Current Status', value: 'keep' },
			{ name: 'Mark as Not Sent', value: 'unsent' },
			{ name: 'Mark as Sent', value: 'sent' },
		],
		description: 'Keep, set, or clear the sent status',
	},
	{
		displayName: 'Sent Date',
		name: 'sentDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['update'], { sentMode: ['sent'] }),
		description: 'Date the document was sent. Leave empty to use today.',
	},
	{
		displayName: 'Sent Notes',
		name: 'sentNotes',
		type: 'string',
		default: '',
		displayOptions: when(['update'], { sentMode: ['sent'] }),
		description: 'Note stored with the sent status',
	},
	{
		displayName: 'Custom Status',
		name: 'customStatusMode',
		type: 'options',
		default: 'keep',
		displayOptions: when(['update']),
		options: [
			{ name: 'Clear Custom Status', value: 'clear' },
			{ name: 'Keep Current Status', value: 'keep' },
			{ name: 'Set Custom Status', value: 'set' },
		],
		description: 'Keep, set, or clear the custom status',
	},
	{
		displayName: 'Status Name',
		name: 'customStatusName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: when(['update'], { customStatusMode: ['set'] }),
		description: 'Name of the custom status',
	},
	{
		displayName: 'Status Date',
		name: 'customStatusDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['update'], { customStatusMode: ['set'] }),
		description: 'Date of the custom status. Leave empty to use today.',
	},
	{
		displayName: 'Status Notes',
		name: 'customStatusNotes',
		type: 'string',
		default: '',
		displayOptions: when(['update'], { customStatusMode: ['set'] }),
		description: 'Note stored with the custom status',
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['update']),
		options: [
			buyerReferenceField,
			{
				displayName: 'Clear Fields',
				name: 'clearFields',
				type: 'multiOptions',
				default: [],
				options: [
					{ name: 'Buyer Reference', value: 'buyerReference' },
					{ name: 'Discount', value: 'discountRate' },
					{
						name: 'Due Date',
						value: 'dueDate',
						description: 'BillMore sets the due date from the payment term again',
					},
					{ name: 'Introduction', value: 'introduction' },
					{ name: 'Notes', value: 'notes' },
					{ name: 'Order Reference', value: 'orderReference' },
				],
				description:
					'Fields to empty on the document. A value set in Update Fields for the same field is ignored.',
			},
			dateField,
			discountRateField(true),
			dueDateField(true),
			{
				displayName: 'Export Type',
				name: 'exportType',
				type: 'options',
				default: 'pdf',
				options: exportTypes,
				description: 'File that BillMore generates. PDF skips e-invoice checks.',
			},
			finalizeField,
			introductionField(true),
			languageField(true),
			linesField('lines', false),
			notesField(true),
			orderReferenceField,
			priceLayoutField(true),
			vatRegulationField(true),
		],
	},
	{
		displayName: 'Recipient',
		name: 'recipient',
		type: 'string',
		placeholder: 'name@email.com',
		default: '',
		required: true,
		displayOptions: when(['send']),
		description: 'Email address that receives the document',
		routing: { send: { type: 'body', property: 'recipient' } },
	},
	{
		displayName: 'Subject',
		name: 'subject',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. Invoice RE-2026-0042',
		displayOptions: when(['send']),
		description: 'Subject line of the email',
		routing: { send: { type: 'body', property: 'subject' } },
	},
	{
		displayName: 'Message',
		name: 'message',
		type: 'string',
		typeOptions: { rows: 4 },
		default: '',
		required: true,
		displayOptions: when(['send']),
		description: 'Plain-text body of the email',
		routing: { send: { type: 'body', property: 'message' } },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: when(['send']),
		options: [
			{
				displayName: 'Send Copy',
				name: 'sendCopy',
				type: 'boolean',
				default: false,
				description: 'Whether you also receive a copy of the email',
				routing: { send: { type: 'body', property: 'sendCopy' } },
			},
		],
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: when(['cancel']),
		options: [
			{
				displayName: 'Cancellation Reason',
				name: 'cancellationReason',
				type: 'string',
				default: '',
				description: 'Reason stored on the cancelled invoice',
			},
		],
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: false,
		displayOptions: {
			show: {
				resource: ['accounting', 'contact', 'document'],
				operation: ['get', 'getAll'],
			},
		},
		description: 'Whether to return a simplified version of the response instead of the raw data',
		routing: {
			output: {
				postReceive: [simplifyItem],
			},
		},
	},
];

async function createPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const clientMode = this.getNodeParameter('clientMode', 'none') as string;
	const dateMode = this.getNodeParameter('dateMode', 'today') as string;
	const serviceDateMode = this.getNodeParameter('createServiceDateMode', 'none') as string;
	const withServiceDate = serviceDateMode === 'set';
	const additionalFields = asCollection(this.getNodeParameter('additionalFields', {}));
	const input = createDocumentInput(
		{
			type: this.getNodeParameter('type') as string,
			exportType: this.getNodeParameter('exportType', 'pdf') as string,
			clientMode,
			clientId: this.getNodeParameter('clientId', ''),
			client: this.getNodeParameter('client', {}) as CreateClient,
			clientAddressMode: this.getNodeParameter('clientAddressMode', 'lines') as string,
			lines: this.getNodeParameter('lines', {}),
			dateMode,
			date: dateMode === 'set' ? (this.getNodeParameter('documentDate', '') as string) : '',
			serviceDateMode,
			serviceDate: withServiceDate ? (this.getNodeParameter('serviceDate', '') as string) : '',
			serviceDateType: withServiceDate ? (this.getNodeParameter('serviceDateType', '') as string) : '',
			serviceDateEnd: withServiceDate ? (this.getNodeParameter('serviceDateEnd', '') as string) : '',
			paidMode: this.getNodeParameter('paidMode', 'unpaid') as string,
			paidDate: this.getNodeParameter('paidDate', '') as string,
			paidNotes: this.getNodeParameter('paidNotes', '') as string,
		},
		additionalFields,
	);
	const body = buildCreateDocumentBody(input);
	const builtLines = body.lines as Array<{ type?: string }>;
	if (!builtLines.some((line) => line.type !== 'text')) {
		throw new NodeOperationError(this.getNode(), 'Add at least one priced line');
	}
	if (clientMode === 'inline' && !(body.client as { name?: string } | undefined)?.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the client name');
	}
	// Without this, a date that cannot be read would turn into today's date unnoticed.
	if (dateMode === 'set' && !body.date) {
		throw new NodeOperationError(this.getNode(), 'Enter the document date, for example 2026-12-09');
	}
	assertServicePeriodEnd(this, body);
	requestOptions.body = body;
	return withIdempotencyKey(requestOptions, additionalFields.idempotencyKey);
}

/** A service period has a start and an end. The form marks the end as required; this covers an expression that returns nothing. */
function assertServicePeriodEnd(
	context: IExecuteSingleFunctions,
	body: { serviceDateType?: unknown; serviceDateEnd?: unknown },
): void {
	if (body.serviceDateType === 'service-period' && !body.serviceDateEnd) {
		throw new NodeOperationError(
			context.getNode(),
			'Enter the end of the service period, for example 2026-12-31',
		);
	}
}

interface CreateClient {
	name?: string;
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const clientMode = this.getNodeParameter('updateClientMode', 'keep') as string;
	const input = updateDocumentInput(
		{
			serviceDateMode: this.getNodeParameter('serviceDateMode', 'keep') as string,
			serviceDate: this.getNodeParameter('updateServiceDate', '') as string,
			serviceDateType: this.getNodeParameter('updateServiceDateType', '') as string,
			serviceDateEnd: this.getNodeParameter('updateServiceDateEnd', '') as string,
			clientMode,
			clientId: this.getNodeParameter('updateClientId', ''),
			client: this.getNodeParameter('updateClient', {}) as CreateClient,
			clientAddressMode: this.getNodeParameter('updateClientAddressMode', 'lines') as string,
			paidMode: this.getNodeParameter('updatePaidMode', 'keep') as string,
			paidDate: this.getNodeParameter('updatePaidDate', '') as string,
			paidNotes: this.getNodeParameter('updatePaidNotes', '') as string,
			sentMode: this.getNodeParameter('sentMode', 'keep') as string,
			sentDate: this.getNodeParameter('sentDate', '') as string,
			sentNotes: this.getNodeParameter('sentNotes', '') as string,
			customStatusMode: this.getNodeParameter('customStatusMode', 'keep') as string,
			customStatusName: this.getNodeParameter('customStatusName', '') as string,
			customStatusDate: this.getNodeParameter('customStatusDate', '') as string,
			customStatusNotes: this.getNodeParameter('customStatusNotes', '') as string,
		},
		asCollection(this.getNodeParameter('updateFields', {})),
	);
	const body = buildUpdateDocumentBody(input);
	if (clientMode === 'inline' && !(body.client as { name?: string } | undefined)?.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the client name');
	}
	assertServicePeriodEnd(this, body);
	requestOptions.body = body;
	return requestOptions;
}

async function cancelPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	requestOptions.body = cancelDocumentBody(asCollection(this.getNodeParameter('options', {})));
	return requestOptions;
}

async function listDocuments(this: IExecuteSingleFunctions) {
	const query = documentListQuery(
		asCollection(this.getNodeParameter('filters', {})),
		asCollection(this.getNodeParameter('options', {})),
	);
	return listBillmore.call(this, '/documents', query as IDataObject, documentListKeys);
}

async function downloadDocumentFile(this: IExecuteSingleFunctions) {
	const path = recordPath(this, documentPath('/file'));
	return downloadBillmoreFile(this, `${BASE_URL}${path}`, 'document');
}

async function downloadCancellationFile(this: IExecuteSingleFunctions) {
	const path = recordPath(this, documentPath('/cancellation/file'));
	return downloadBillmoreFile(this, `${BASE_URL}${path}`, 'cancellation');
}
