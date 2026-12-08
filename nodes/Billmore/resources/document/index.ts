import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

import { downloadBillmoreFile } from '../../shared/binary';
import { BASE_URL } from '../../shared/constants';
import { countryOptions } from '../../shared/countries';
import { listBillmore } from '../../shared/list';
import { idLocator } from '../../shared/locators';
import { documentListKeys, simplifyItem } from '../../shared/simplify';
import { buildCreateDocumentBody, buildUpdateDocumentBody } from './body';

const documentResource = { resource: ['document'] };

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
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName: 'Lines',
		name,
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Line',
		default: {},
		required,
		description: required
			? 'Priced lines and optional text blocks. At least one priced line is required.'
			: 'Replaces every line on the document. Leave this out to keep the current lines.',
		displayOptions,
		options: [
			{
				displayName: 'Line',
				name: 'line',
				values: lineValues(),
			},
		],
	};
}

function clientDetails(name: string, displayOptions: INodeProperties['displayOptions']): INodeProperties {
	return {
		displayName: 'Client Details',
		name,
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		description: 'Stored on the document only. No contact is created.',
		displayOptions,
		options: [
			{
				displayName: 'Address Line 1',
				name: 'address1',
				type: 'string',
				default: '',
				description: 'First line of the address',
			},
			{
				displayName: 'Address Line 2',
				name: 'address2',
				type: 'string',
				default: '',
				description: 'Often the postcode and city, for example 10115 Berlin',
			},
			{
				displayName: 'Address Line 3',
				name: 'address3',
				type: 'string',
				default: '',
				description: 'Third line of the address',
			},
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
				request: {
					method: 'POST',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}/cancel',
				},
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
				request: {
					method: 'DELETE',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}',
				},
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
				request: {
					method: 'GET',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}/cancellation/file',
				},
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
				request: {
					method: 'GET',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}/file',
				},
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
				request: {
					method: 'GET',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}',
				},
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
				request: {
					method: 'POST',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}/send',
				},
			},
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update a document',
			description: 'Change a document. Only the fields you fill in are sent.',
			routing: {
				request: {
					method: 'PATCH',
					url: '=/documents/{{ toPathSegment($parameter.documentId) }}',
				},
				send: {
					preSend: [updatePreSend],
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
		displayName: 'Date',
		name: 'date',
		type: 'dateTime',
		default: '',
		displayOptions: when(['create', 'update']),
		description: 'Document date. Leave empty on create to use today, and on update to keep the current date.',
	},
	{
		displayName: 'Document Number',
		name: 'number',
		type: 'string',
		default: '',
		placeholder: 'e.g. RE-2026-0042',
		displayOptions: when(['create']),
		description: 'Leave empty and BillMore assigns the next number',
	},
	{
		displayName: 'Service Date',
		name: 'serviceDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['create'], { type: ['invoice'] }),
		description: 'Service or delivery date. Invoices only.',
	},
	{
		displayName: 'Service Date Type',
		name: 'serviceDateType',
		type: 'options',
		default: 'service-date',
		displayOptions: when(['create'], { type: ['invoice'] }),
		options: [
			{ name: 'Delivery Date', value: 'delivery-date' },
			{ name: 'Service Date', value: 'service-date' },
			{ name: 'Service Period', value: 'service-period' },
		],
		description: 'Label used for the service date on the invoice',
	},
	{
		displayName: 'Service Date End',
		name: 'serviceDateEnd',
		type: 'dateTime',
		default: '',
		displayOptions: when(['create'], { type: ['invoice'], serviceDateType: ['service-period'] }),
		description: 'End of the service period',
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
	clientDetails('client', when(['create'], { clientMode: ['inline'] })),
	linesField('lines', true, when(['create'])),
	{
		displayName: 'Due Date',
		name: 'dueDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['create'], { type: ['invoice'] }),
		description: 'Payment due date. Leave empty and BillMore uses the payment term.',
	},
	{
		displayName: 'Introduction',
		name: 'introduction',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: when(['create', 'update']),
		description: 'Text above the line items. Leave empty on update to keep the current text. To remove it, use Clear Fields.',
	},
	{
		displayName: 'Notes',
		name: 'notes',
		type: 'string',
		typeOptions: { rows: 3 },
		default: '',
		displayOptions: when(['create', 'update']),
		description: 'Text below the line items. Leave empty on update to keep the current text. To remove it, use Clear Fields.',
	},
	{
		displayName: 'Price Layout',
		name: 'priceLayout',
		type: 'options',
		default: '',
		displayOptions: when(['create', 'update']),
		options: [
			{ name: 'Company Default', value: '' },
			{ name: 'Gross', value: 'gross' },
			{ name: 'Net', value: 'net' },
		],
		description: 'How prices are shown. Company default keeps the company setting.',
	},
	{
		displayName: 'VAT Regulation',
		name: 'vatRegulation',
		type: 'options',
		default: '',
		displayOptions: when(['create', 'update']),
		options: [
			{ name: 'Company Default', value: '' },
			{ name: 'Intra-Community Supply', value: 'intra-community-supply' },
			{ name: 'Reverse Charge', value: 'reverse-charge' },
			{ name: 'Standard', value: 'standard' },
		],
		description: 'Tax rule for this document. Company default keeps the company setting.',
	},
	{
		displayName: 'Discount Rate',
		name: 'discountRate',
		type: 'number',
		default: 0,
		typeOptions: { minValue: 0, maxValue: 100 },
		displayOptions: when(['create', 'update']),
		description: 'Percentage discount from 0 to 100. Zero keeps the current value on update. To remove it, use Clear Fields.',
	},
	{
		displayName: 'Export Type',
		name: 'exportType',
		type: 'options',
		default: 'pdf',
		displayOptions: when(['create']),
		options: [
			{ name: 'Factur-X / ZUGFeRD', value: 'factur-x' },
			{ name: 'PDF', value: 'pdf' },
			{ name: 'XRechnung', value: 'xrechnung' },
		],
		description: 'File that BillMore generates. PDF skips e-invoice checks.',
	},
	{
		displayName: 'Language',
		name: 'language',
		type: 'options',
		default: '',
		displayOptions: when(['create', 'update']),
		options: [
			{ name: 'Company Default', value: '' },
			{ name: 'English', value: 'en' },
			{ name: 'German', value: 'de' },
		],
		description: 'Language of the PDF labels. Company default keeps the company setting.',
	},
	{
		displayName: 'Buyer Reference',
		name: 'buyerReference',
		type: 'string',
		default: '',
		placeholder: 'e.g. 04011000-12345-34',
		displayOptions: when(['create', 'update']),
		description: 'Buyer reference or Leitweg-ID for the e-invoice',
	},
	{
		displayName: 'Order Reference',
		name: 'orderReference',
		type: 'string',
		default: '',
		placeholder: 'e.g. PO-2026-4711',
		displayOptions: when(['create', 'update']),
		description: 'Purchase order reference of the buyer',
	},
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
		displayName: 'Finalize',
		name: 'finalized',
		type: 'boolean',
		default: false,
		displayOptions: when(['create', 'update']),
		description: 'Whether to finalize the document so its content can no longer change',
	},
	{
		displayName: 'Clear Fields',
		name: 'clearFields',
		type: 'multiOptions',
		default: [],
		displayOptions: when(['update']),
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
		description: 'Fields to empty on the document. A value entered above for the same field is ignored.',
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
		displayOptions: when(['update'], { serviceDateMode: ['set'] }),
		options: [
			{ name: 'Delivery Date', value: 'delivery-date' },
			{ name: 'Service Date', value: 'service-date' },
			{ name: 'Service Period', value: 'service-period' },
		],
		description: 'Label used for the service date on the invoice',
	},
	{
		displayName: 'Service Date End',
		name: 'updateServiceDateEnd',
		type: 'dateTime',
		default: '',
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
	clientDetails('updateClient', when(['update'], { updateClientMode: ['inline'] })),
	linesField('updateLines', false, when(['update'])),
	{
		displayName: 'Due Date',
		name: 'updateDueDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['update']),
		description: 'Payment due date. Invoices only. Leave empty to keep the current date, or use Clear Fields to apply the payment term again.',
	},
	{
		displayName: 'Export Type',
		name: 'updateExportType',
		type: 'options',
		default: '',
		displayOptions: when(['update']),
		options: [
			{ name: 'Factur-X / ZUGFeRD', value: 'factur-x' },
			{ name: 'Keep Current', value: '' },
			{ name: 'PDF', value: 'pdf' },
			{ name: 'XRechnung', value: 'xrechnung' },
		],
		description: 'File format. Keep current leaves the document as it is.',
	},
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
		displayName: 'Send Copy',
		name: 'sendCopy',
		type: 'boolean',
		default: false,
		displayOptions: when(['send']),
		description: 'Whether you also receive a copy of the email',
		routing: { send: { type: 'body', property: 'sendCopy' } },
	},
	{
		displayName: 'Cancellation Reason',
		name: 'cancellationReason',
		type: 'string',
		default: '',
		displayOptions: when(['cancel']),
		description: 'Optional reason stored on the cancelled invoice',
		routing: {
			send: {
				type: 'body',
				property: 'cancellationReason',
				value: '={{ $value || undefined }}',
			},
		},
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
	const lines = this.getNodeParameter('lines', {});
	const clientMode = this.getNodeParameter('clientMode', 'none') as string;
	const body = buildCreateDocumentBody({
		type: this.getNodeParameter('type') as string,
		date: this.getNodeParameter('date', '') as string,
		number: this.getNodeParameter('number', '') as string,
		serviceDate: this.getNodeParameter('serviceDate', '') as string,
		serviceDateType: this.getNodeParameter('serviceDateType', '') as string,
		serviceDateEnd: this.getNodeParameter('serviceDateEnd', '') as string,
		clientMode,
		clientId: this.getNodeParameter('clientId', ''),
		client: this.getNodeParameter('client', {}) as CreateClient,
		lines,
		introduction: this.getNodeParameter('introduction', '') as string,
		notes: this.getNodeParameter('notes', '') as string,
		priceLayout: this.getNodeParameter('priceLayout', '') as string,
		vatRegulation: this.getNodeParameter('vatRegulation', '') as string,
		discountRate: this.getNodeParameter('discountRate', 0),
		exportType: this.getNodeParameter('exportType', 'pdf') as string,
		paidMode: this.getNodeParameter('paidMode', 'unpaid') as string,
		paidDate: this.getNodeParameter('paidDate', '') as string,
		paidNotes: this.getNodeParameter('paidNotes', '') as string,
		finalized: this.getNodeParameter('finalized', false) as boolean,
		language: this.getNodeParameter('language', '') as string,
		dueDate: this.getNodeParameter('dueDate', '') as string,
		buyerReference: this.getNodeParameter('buyerReference', '') as string,
		orderReference: this.getNodeParameter('orderReference', '') as string,
	});
	const builtLines = body.lines as Array<{ type?: string }>;
	if (!builtLines.some((line) => line.type !== 'text')) {
		throw new NodeOperationError(this.getNode(), 'Add at least one priced line');
	}
	if (clientMode === 'inline' && !(body.client as { name?: string } | undefined)?.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the client name');
	}
	requestOptions.body = body;
	return requestOptions;
}

interface CreateClient {
	name?: string;
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const clientMode = this.getNodeParameter('updateClientMode', 'keep') as string;
	const body = buildUpdateDocumentBody({
		date: this.getNodeParameter('date', '') as string,
		serviceDateMode: this.getNodeParameter('serviceDateMode', 'keep') as string,
		serviceDate: this.getNodeParameter('updateServiceDate', '') as string,
		serviceDateType: this.getNodeParameter('updateServiceDateType', '') as string,
		serviceDateEnd: this.getNodeParameter('updateServiceDateEnd', '') as string,
		clientMode,
		clientId: this.getNodeParameter('updateClientId', ''),
		client: this.getNodeParameter('updateClient', {}) as CreateClient,
		lines: this.getNodeParameter('updateLines', {}),
		introduction: this.getNodeParameter('introduction', '') as string,
		notes: this.getNodeParameter('notes', '') as string,
		language: this.getNodeParameter('language', '') as string,
		priceLayout: this.getNodeParameter('priceLayout', '') as string,
		vatRegulation: this.getNodeParameter('vatRegulation', '') as string,
		discountRate: this.getNodeParameter('discountRate', 0),
		exportType: this.getNodeParameter('updateExportType', '') as string,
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
		finalized: this.getNodeParameter('finalized', false) as boolean,
		dueDate: this.getNodeParameter('updateDueDate', '') as string,
		buyerReference: this.getNodeParameter('buyerReference', '') as string,
		orderReference: this.getNodeParameter('orderReference', '') as string,
		clearFields: this.getNodeParameter('clearFields', []) as string[],
	});
	if (clientMode === 'inline' && !(body.client as { name?: string } | undefined)?.name) {
		throw new NodeOperationError(this.getNode(), 'Enter the client name');
	}
	requestOptions.body = body;
	return requestOptions;
}

async function listDocuments(this: IExecuteSingleFunctions) {
	const filters = this.getNodeParameter('filters', {}) as IDataObject;
	return listBillmore.call(this, '/documents', listQuery(filters), documentListKeys);
}

function listQuery(filters: IDataObject): IDataObject {
	const query: IDataObject = {};
	const text = (key: string) => {
		const value = filters[key];
		if (typeof value === 'string' && value.trim()) query[key] = value.trim();
	};
	text('type');
	text('paid');
	text('sent');
	text('finalized');
	text('cancelled');
	text('sort');
	const from = calendarFromFilter(filters.from);
	const to = calendarFromFilter(filters.to);
	if (from) query.from = from;
	if (to) query.to = to;
	const contact = filters.clientId as { value?: string } | undefined;
	if (contact?.value) query.clientId = contact.value;
	return query;
}

function calendarFromFilter(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length < 10) return undefined;
	const day = value.slice(0, 10);
	return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
}

async function downloadDocumentFile(this: IExecuteSingleFunctions) {
	const id = this.getNodeParameter('documentId', '', { extractValue: true }) as string;
	return downloadBillmoreFile(this, `${BASE_URL}/documents/${encodeURIComponent(id)}/file`, 'document');
}

async function downloadCancellationFile(this: IExecuteSingleFunctions) {
	const id = this.getNodeParameter('documentId', '', { extractValue: true }) as string;
	return downloadBillmoreFile(
		this,
		`${BASE_URL}/documents/${encodeURIComponent(id)}/cancellation/file`,
		'cancellation',
	);
}
