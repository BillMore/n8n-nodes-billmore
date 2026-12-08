import {
	NodeOperationError,
	type IDataObject,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

import { billmoreStatusError, downloadBillmoreFile, messageFromBody } from '../../shared/binary';
import { BASE_URL, RECEIPT_MAX_BYTES } from '../../shared/constants';
import { listBillmore } from '../../shared/list';
import { idLocator } from '../../shared/locators';
import { accountingKeys } from '../../shared/simplify';
import { buildAccountingBody, positionsFrom, type AccountingInput } from './body';

const accountingResource = { resource: ['accounting'] };

function when(
	operation: string[],
	extra: Record<string, string[]> = {},
): INodeProperties['displayOptions'] {
	return { show: { ...accountingResource, operation, ...extra } };
}

const statusFlag = [
	{ name: 'Any', value: '' },
	{ name: 'No', value: 'false' },
	{ name: 'Yes', value: 'true' },
];

const bookingTypes = [
	{ name: 'Expense', value: 'expense' },
	{ name: 'Revenue', value: 'revenue' },
];

const amountSources = [
	{ name: 'Bank', value: 'bank' },
	{ name: 'Estimate', value: 'estimate' },
];

export const accountingOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'getAll',
	displayOptions: { show: accountingResource },
	options: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create an accounting entry',
			description: 'Create a revenue or expense booking',
			routing: {
				request: { method: 'POST', url: '/accounting' },
				send: { preSend: [createPreSend] },
			},
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete an accounting entry',
			description: 'Delete a booking that is not finalized',
			routing: {
				request: {
					method: 'DELETE',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}',
				},
				output: {
					postReceive: [
						{ type: 'set', properties: { value: '={{ { "deleted": true } }}' } },
					],
				},
			},
		},
		{
			name: 'Delete Receipt',
			value: 'deleteReceipt',
			action: 'Delete a receipt',
			description: 'Remove the receipt file and keep the booking',
			routing: {
				request: {
					method: 'DELETE',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}/receipt',
				},
				output: {
					postReceive: [
						{ type: 'set', properties: { value: '={{ { "deleted": true } }}' } },
					],
				},
			},
		},
		{
			name: 'Download Receipt',
			value: 'downloadReceipt',
			action: 'Download a receipt',
			description: 'Download the PDF or XML stored on the booking',
			routing: {
				request: {
					method: 'GET',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}/receipt',
				},
				send: { paginate: true },
				operations: { pagination: downloadReceiptFile },
			},
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get an accounting entry',
			description: 'Get one booking with its lines and receipt info',
			routing: {
				request: {
					method: 'GET',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}',
				},
			},
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many accounting entries',
			description: 'List bookings, optionally filtered',
			routing: {
				request: { method: 'GET', url: '/accounting' },
				send: { paginate: true },
				operations: { pagination: listAccounting },
			},
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update an accounting entry',
			description: 'Change a booking. Only the fields you fill in are sent.',
			routing: {
				request: {
					method: 'PATCH',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}',
				},
				send: { preSend: [updatePreSend] },
			},
		},
		{
			name: 'Upload Receipt',
			value: 'uploadReceipt',
			action: 'Upload a receipt',
			description: 'Upload a PDF or XML receipt. This replaces the receipt already stored.',
			routing: {
				request: {
					method: 'PUT',
					url: '=/accounting/{{ toPathSegment($parameter.accountingId) }}/receipt',
				},
				send: { paginate: true },
				operations: { pagination: uploadReceiptFile },
			},
		},
	],
};

export const accountingFields: INodeProperties[] = [
	{
		...idLocator({
			name: 'accountingId',
			displayName: 'Accounting Entry',
			description: 'The booking to use',
			searchListMethod: 'searchAccounting',
		}),
		displayOptions: when(['get', 'update', 'delete', 'uploadReceipt', 'downloadReceipt', 'deleteReceipt']),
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
			show: { resource: ['accounting'], operation: ['getAll'], returnAll: [false] },
		},
	},
	{
		displayName: 'Filters',
		name: 'accountingFilters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: when(['getAll']),
		options: [
			{
				displayName: 'Booking Type',
				name: 'type',
				type: 'options',
				default: '',
				options: [{ name: 'Any', value: '' }, ...bookingTypes],
				description: 'Filter by revenue or expense',
			},
			{
				displayName: 'Contact',
				name: 'clientId',
				type: 'resourceLocator',
				default: { mode: 'list', value: '' },
				description: 'Only bookings linked to this contact',
				modes: idLocator({
					name: 'clientId',
					displayName: 'Contact',
					description: 'Only bookings linked to this contact',
					searchListMethod: 'searchContacts',
					required: false,
				}).modes,
			},
			{
				displayName: 'From Date',
				name: 'from',
				type: 'dateTime',
				default: '',
				description: 'Booking date on or after this day',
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
				displayName: 'To Date',
				name: 'to',
				type: 'dateTime',
				default: '',
				description: 'Booking date on or before this day',
			},
		],
	},
	{
		displayName: 'Booking Type',
		name: 'bookingType',
		type: 'options',
		default: 'revenue',
		required: true,
		options: bookingTypes,
		displayOptions: when(['create']),
		description: 'Revenue or expense',
	},
	{
		displayName: 'Date',
		name: 'bookingDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(['create']),
		description: 'Booking date',
	},
	{
		displayName: 'Date',
		name: 'updateBookingDate',
		type: 'dateTime',
		default: '',
		displayOptions: when(['update']),
		description: 'New booking date. Leave empty to keep the current date.',
	},
	{
		displayName: 'Document Number',
		name: 'bookingDocumentNumber',
		type: 'string',
		default: '',
		placeholder: 'e.g. RE-2026-0042',
		displayOptions: when(['create', 'update']),
		description: 'Receipt or invoice number. Leave empty on update to keep the current number. To remove it, use Clear Fields.',
	},
	{
		displayName: 'Payment',
		name: 'paymentStatus',
		type: 'options',
		default: 'unpaid',
		options: [
			{ name: 'Not Paid', value: 'unpaid' },
			{ name: 'Paid', value: 'paid' },
		],
		displayOptions: when(['create']),
		description: 'Whether this booking is already paid',
	},
	{
		displayName: 'Payment',
		name: 'updatePaymentStatus',
		type: 'options',
		default: '',
		options: [
			{ name: 'Keep Current', value: '' },
			{ name: 'Mark as Not Paid', value: 'unpaid' },
			{ name: 'Mark as Paid', value: 'paid' },
		],
		displayOptions: when(['update']),
		description: 'Mark as not paid also clears the paid date',
	},
	dateField('Paid Date', 'bookingPaidDate', 'Leave empty to use the booking date', when(['create'], { paymentStatus: ['paid'] })),
	dateField(
		'Paid Date',
		'updateBookingPaidDate',
		'Leave empty to use the booking date',
		when(['update'], { updatePaymentStatus: ['paid'] }),
	),
	dateField(
		'Due Date',
		'bookingDueDate',
		'Due date of the invoice. Leave empty to skip it. On update, use Clear Fields to remove it.',
		when(['create', 'update']),
	),
	dateField(
		'Service Date',
		'bookingServiceDate',
		'Service date. For a period, use the last day. Leave empty to skip it. On update, use Clear Fields to remove it.',
		when(['create', 'update']),
	),
	{
		...idLocator({
			name: 'bookingClientId',
			displayName: 'Contact',
			description: 'Contact linked to this booking. Leave empty to skip it. On update, use Clear Fields to unlink it.',
			searchListMethod: 'searchContacts',
			required: false,
		}),
		displayOptions: when(['create', 'update']),
	},
	{
		displayName: 'Clear Fields',
		name: 'clearFields',
		type: 'multiOptions',
		default: [],
		displayOptions: when(['update']),
		options: [
			{ name: 'Contact', value: 'clientId' },
			{ name: 'Document Number', value: 'documentNumber' },
			{ name: 'Due Date', value: 'dueDate' },
			{ name: 'Service Date', value: 'serviceDate' },
		],
		description:
			'Fields to empty on the booking. A value entered above for the same field is ignored. Mark as not paid clears the paid date, and Remove Foreign Currency clears the currency block.',
	},
	{
		displayName: 'Price Layout',
		name: 'bookingPriceLayout',
		type: 'options',
		default: 'gross',
		options: [
			{ name: 'Gross', value: 'gross' },
			{ name: 'Net', value: 'net' },
		],
		displayOptions: when(['create']),
		description: 'Whether the position amounts are gross or net',
	},
	{
		displayName: 'Price Layout',
		name: 'updateBookingPriceLayout',
		type: 'options',
		default: '',
		options: [
			{ name: 'Gross', value: 'gross' },
			{ name: 'Keep Current', value: '' },
			{ name: 'Net', value: 'net' },
		],
		displayOptions: when(['update']),
		description: 'Leave this on keep current to leave the stored price layout unchanged',
	},
	positionsField('positions', 'At least one line. Each line needs a reference and an amount.', when(['create'])),
	positionsField(
		'updatePositions',
		'If you add lines, they replace every line stored on the booking. Leave this empty to keep the current lines.',
		when(['update']),
	),
	{
		displayName: 'Currency',
		name: 'currencyMode',
		type: 'options',
		default: '',
		options: [
			{ name: 'Company Currency', value: '' },
			{ name: 'Foreign Currency', value: 'foreign' },
		],
		displayOptions: when(['create']),
		description: 'Company currency, or a receipt issued in another currency',
	},
	{
		displayName: 'Currency',
		name: 'updateCurrencyMode',
		type: 'options',
		default: '',
		options: [
			{ name: 'Foreign Currency', value: 'foreign' },
			{ name: 'Keep Current', value: '' },
			{ name: 'Remove Foreign Currency', value: 'remove' },
		],
		displayOptions: when(['update']),
		description: 'Keep, replace, or remove the foreign currency block',
	},
	...foreignFields(false),
	...foreignFields(true),
	{
		displayName: 'File Type',
		name: 'receiptMimeType',
		type: 'options',
		default: 'application/pdf',
		options: [
			{ name: 'PDF', value: 'application/pdf' },
			{ name: 'XML', value: 'application/xml' },
		],
		displayOptions: when(['uploadReceipt']),
		description: 'Type of the receipt file. It must match the file you upload.',
	},
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		placeholder: 'e.g. data',
		displayOptions: when(['uploadReceipt']),
		description: 'Name of the binary property that holds the receipt file',
	},
];

function dateField(
	displayName: string,
	name: string,
	description: string,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName,
		name,
		type: 'dateTime',
		default: '',
		displayOptions,
		description,
	};
}

function positionsField(
	name: string,
	description: string,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName: 'Positions',
		name,
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		placeholder: 'Add Position',
		default: {},
		displayOptions,
		description,
		options: [
			{
				displayName: 'Position',
				name: 'position',
				values: [
					{
						displayName: 'Reference',
						name: 'reference',
						type: 'string',
						default: '',
						required: true,
						description: 'Short description of the line',
					},
					{
						displayName: 'Amount',
						name: 'amount',
						type: 'number',
						default: 0,
						required: true,
						description: 'Gross when price layout is gross, net when it is net',
					},
					{
						displayName: 'Tax Rate',
						name: 'taxRate',
						type: 'number',
						default: 0,
						description: 'Tax percentage. 0 means no tax.',
					},
					{
						displayName: 'Account',
						name: 'account',
						type: 'number',
						default: 0,
						description: 'SKR account number, for example 6805. Leave 0 for a line without an account.',
					},
				],
			},
		],
	};
}

function foreignFields(update: boolean): INodeProperties[] {
	const displayOptions = update
		? when(['update'], { updateCurrencyMode: ['foreign'] })
		: when(['create'], { currencyMode: ['foreign'] });
	const amount = update ? 'updateForeignAmount' : 'foreignAmount';
	const currency = update ? 'updateForeignCurrencyCode' : 'foreignCurrencyCode';
	const source = update ? 'updateForeignAmountSource' : 'foreignAmountSource';
	const rate = update ? 'updateForeignRate' : 'foreignRate';
	const rateDate = update ? 'updateForeignRateDate' : 'foreignRateDate';
	return [
		{
			displayName: 'Document Amount',
			name: amount,
			type: 'number',
			default: 0,
			required: true,
			displayOptions,
			description: 'Original amount in the document currency. Position amounts stay in the company currency.',
		},
		{
			displayName: 'Currency',
			name: currency,
			type: 'string',
			default: '',
			required: true,
			placeholder: 'e.g. USD',
			displayOptions,
			description: 'Three-letter currency code',
		},
		{
			displayName: 'Amount Source',
			name: source,
			type: 'options',
			default: 'estimate',
			options: amountSources,
			displayOptions,
			description: 'Estimate multiplies the document amount by the rate. Bank uses the amount the bank debited.',
		},
		{
			displayName: 'Exchange Rate',
			name: rate,
			type: 'number',
			default: 0,
			displayOptions,
			description: 'How many company-currency units one document-currency unit is worth. Leave 0 if there is no rate.',
		},
		{
			displayName: 'Rate Date',
			name: rateDate,
			type: 'dateTime',
			default: '',
			displayOptions,
			description: 'Day the exchange rate refers to. Leave empty to skip it.',
		},
	];
}

function foreignInput(context: IExecuteSingleFunctions, update: boolean): Pick<
	AccountingInput,
	'foreignAmount' | 'foreignCurrencyCode' | 'foreignAmountSource' | 'foreignRate' | 'foreignRateDate'
> {
	return {
		foreignAmount: context.getNodeParameter(update ? 'updateForeignAmount' : 'foreignAmount', 0),
		foreignCurrencyCode: context.getNodeParameter(
			update ? 'updateForeignCurrencyCode' : 'foreignCurrencyCode',
			'',
		) as string,
		foreignAmountSource: context.getNodeParameter(
			update ? 'updateForeignAmountSource' : 'foreignAmountSource',
			'estimate',
		) as string,
		foreignRate: context.getNodeParameter(update ? 'updateForeignRate' : 'foreignRate', 0),
		foreignRateDate: context.getNodeParameter(
			update ? 'updateForeignRateDate' : 'foreignRateDate',
			'',
		) as string,
	};
}

function assertForeign(context: IExecuteSingleFunctions, update: boolean): void {
	const values = foreignInput(context, update);
	const amount = typeof values.foreignAmount === 'number' ? values.foreignAmount : Number(values.foreignAmount);
	if (!Number.isFinite(amount) || amount <= 0) {
		throw new NodeOperationError(context.getNode(), 'Enter a document amount greater than 0');
	}
	const code = values.foreignCurrencyCode?.trim().toUpperCase() ?? '';
	if (!/^[A-Z]{3}$/.test(code)) {
		throw new NodeOperationError(context.getNode(), 'Enter a three-letter currency code, for example USD');
	}
}

function assertPositions(context: IExecuteSingleFunctions, positions: ReturnType<typeof positionsFrom>, create: boolean): void {
	if (create && positions.length === 0) {
		throw new NodeOperationError(context.getNode(), 'Add at least one position');
	}
	if (positions.some((line) => !line.reference)) {
		throw new NodeOperationError(context.getNode(), 'Enter a reference on every position');
	}
}

async function createPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const paymentStatus = this.getNodeParameter('paymentStatus', 'unpaid') as string;
	const currencyMode = this.getNodeParameter('currencyMode', '') as string;
	const positions = positionsFrom(this.getNodeParameter('positions', {}));
	assertPositions(this, positions, true);
	if (currencyMode === 'foreign') assertForeign(this, false);
	const body = buildAccountingBody({
		type: this.getNodeParameter('bookingType') as string,
		date: this.getNodeParameter('bookingDate', '') as string,
		documentNumber: this.getNodeParameter('bookingDocumentNumber', '') as string,
		paymentStatus,
		paidDate: paymentStatus === 'paid' ? (this.getNodeParameter('bookingPaidDate', '') as string) : '',
		dueDate: this.getNodeParameter('bookingDueDate', '') as string,
		serviceDate: this.getNodeParameter('bookingServiceDate', '') as string,
		clientId: this.getNodeParameter('bookingClientId', ''),
		priceLayout: this.getNodeParameter('bookingPriceLayout', 'gross') as string,
		positions: this.getNodeParameter('positions', {}),
		currencyMode,
		...(currencyMode === 'foreign' ? foreignInput(this, false) : {}),
	});
	if (!body.date) {
		throw new NodeOperationError(this.getNode(), 'Enter the booking date');
	}
	if (currencyMode === 'foreign' && !body.foreignCurrency) {
		throw new NodeOperationError(this.getNode(), 'Enter the foreign currency amount, code, and source');
	}
	requestOptions.body = body;
	return requestOptions;
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const paymentStatus = this.getNodeParameter('updatePaymentStatus', '') as string;
	const currencyMode = this.getNodeParameter('updateCurrencyMode', '') as string;
	const positions = positionsFrom(this.getNodeParameter('updatePositions', {}));
	assertPositions(this, positions, false);
	if (currencyMode === 'foreign') assertForeign(this, true);
	const body = buildAccountingBody({
		date: this.getNodeParameter('updateBookingDate', '') as string,
		documentNumber: this.getNodeParameter('bookingDocumentNumber', '') as string,
		paymentStatus,
		paidDate:
			paymentStatus === 'paid' ? (this.getNodeParameter('updateBookingPaidDate', '') as string) : '',
		clearPaidDate: paymentStatus === 'unpaid',
		dueDate: this.getNodeParameter('bookingDueDate', '') as string,
		serviceDate: this.getNodeParameter('bookingServiceDate', '') as string,
		clientId: this.getNodeParameter('bookingClientId', ''),
		priceLayout: this.getNodeParameter('updateBookingPriceLayout', '') as string,
		positions: this.getNodeParameter('updatePositions', {}),
		currencyMode,
		...(currencyMode === 'foreign' ? foreignInput(this, true) : {}),
		clearFields: this.getNodeParameter('clearFields', []) as string[],
	});
	if (currencyMode === 'foreign' && !body.foreignCurrency) {
		throw new NodeOperationError(this.getNode(), 'Enter the foreign currency amount, code, and source');
	}
	requestOptions.body = body;
	return requestOptions;
}

async function listAccounting(this: IExecuteSingleFunctions) {
	const filters = this.getNodeParameter('accountingFilters', {}) as IDataObject;
	return listBillmore.call(this, '/accounting', listQuery(filters), accountingKeys);
}

function listQuery(filters: IDataObject): IDataObject {
	const query: IDataObject = {};
	if (filters.type === 'revenue' || filters.type === 'expense') query.type = filters.type;
	if (filters.paid === 'true' || filters.paid === 'false') query.paid = filters.paid;
	const from = day(filters.from);
	const to = day(filters.to);
	if (from) query.from = from;
	if (to) query.to = to;
	const contact = filters.clientId as { value?: string } | undefined;
	if (contact?.value) query.clientId = contact.value;
	return query;
}

function day(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length < 10) return undefined;
	const date = value.slice(0, 10);
	return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined;
}

async function downloadReceiptFile(this: IExecuteSingleFunctions) {
	const id = this.getNodeParameter('accountingId', '', { extractValue: true }) as string;
	return downloadBillmoreFile(this, `${BASE_URL}/accounting/${encodeURIComponent(id)}/receipt`, 'receipt');
}

async function uploadReceiptFile(this: IExecuteSingleFunctions) {
	const id = this.getNodeParameter('accountingId', '', { extractValue: true }) as string;
	const binaryPropertyName = this.getNodeParameter('binaryPropertyName') as string;
	const mimeType = this.getNodeParameter('receiptMimeType') as string;
	const buffer = await this.helpers.getBinaryDataBuffer(binaryPropertyName);
	if (!buffer.byteLength) {
		throw new NodeOperationError(this.getNode(), 'The file is empty');
	}
	if (buffer.byteLength > RECEIPT_MAX_BYTES) {
		throw new NodeOperationError(this.getNode(), 'The file is larger than 4 MB');
	}
	const response = (await this.helpers.httpRequestWithAuthentication.call(this, 'billmoreApi', {
		method: 'PUT',
		url: `${BASE_URL}/accounting/${encodeURIComponent(id)}/receipt`,
		body: buffer,
		headers: {
			Accept: 'application/json',
			'Content-Type': mimeType,
		},
		json: false,
		encoding: 'arraybuffer',
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as { statusCode: number; body: ArrayBuffer | Buffer };

	if (response.statusCode >= 400) {
		throw billmoreStatusError(this, response.statusCode, messageFromBody(response.body));
	}
	const text = Buffer.isBuffer(response.body)
		? response.body.toString('utf8')
		: Buffer.from(response.body).toString('utf8');
	let json: IDataObject = {};
	if (text) {
		try {
			json = JSON.parse(text) as IDataObject;
		} catch {
			throw new NodeOperationError(this.getNode(), 'BillMore did not return the updated booking');
		}
	}
	return [{ json }];
}
