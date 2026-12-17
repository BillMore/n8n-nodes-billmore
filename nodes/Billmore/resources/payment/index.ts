import { randomUUID } from 'crypto';
import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

import { asCollection, collectionText } from '../../shared/collection';
import { idLocator } from '../../shared/locators';
import { buildPaymentRequest, type PaymentAction } from './body';

const paymentResource = { resource: ['payment'] };
const writeOperations = ['add', 'settle', 'reverse', 'correct'];

function when(
	operation: string[],
	extra: Record<string, string[]> = {},
): INodeProperties['displayOptions'] {
	return { show: { ...paymentResource, operation, ...extra } };
}

const methods = [
	{ name: 'Bank Transfer', value: 'transfer' },
	{ name: 'Card', value: 'card' },
	{ name: 'Cash', value: 'cash' },
	{ name: 'Other', value: 'other' },
];

function paymentPreSend(action: PaymentAction) {
	return async function (
		this: IExecuteSingleFunctions,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		const recordType = this.getNodeParameter('paymentRecordType', 'invoice') as string;
		const locator = recordType === 'accounting' ? 'paymentAccountingId' : 'paymentInvoiceId';
		const recordId = this.getNodeParameter(locator, '', { extractValue: true });
		const write = action !== 'list';
		const options = write ? asCollection(this.getNodeParameter('paymentOptions', {})) : {};
		const result = buildPaymentRequest(
			{
				action,
				recordType,
				recordId: typeof recordId === 'string' || typeof recordId === 'number' ? String(recordId) : '',
				paymentId: action === 'reverse' || action === 'correct' ? (this.getNodeParameter('paymentId', '') as string) : undefined,
				amount: action === 'add' || action === 'correct' ? this.getNodeParameter('paymentAmount', 0) : undefined,
				method: action === 'add' || action === 'correct'
					? (this.getNodeParameter('paymentMethod', '') as string)
					: action === 'settle' ? (this.getNodeParameter('settleMethod', '') as string) : undefined,
				date: write ? this.getNodeParameter('paymentDate', '') : undefined,
				expectedVersion: write ? this.getNodeParameter('expectedVersion', 0) : undefined,
				note: collectionText(options.note),
				operationId: collectionText(options.operationId),
			},
			randomUUID,
		);
		if ('error' in result) {
			throw new NodeOperationError(this.getNode(), result.error);
		}
		requestOptions.url = result.url;
		if (result.body) requestOptions.body = result.body;
		return requestOptions;
	};
}

export const paymentOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'get',
	displayOptions: { show: paymentResource },
	options: [
		{
			name: 'Add',
			value: 'add',
			action: 'Add a payment',
			description: 'Record a payment received for an invoice or paid for a booking',
			routing: { request: { method: 'POST' }, send: { preSend: [paymentPreSend('add')] } },
		},
		{
			name: 'Correct',
			value: 'correct',
			action: 'Correct a payment',
			description: 'Reverse a payment and record the corrected one in its place',
			routing: { request: { method: 'POST' }, send: { preSend: [paymentPreSend('correct')] } },
		},
		{
			name: 'Get',
			value: 'get',
			action: 'Get the payments of a record',
			description: 'Get the paid and open amount and the payment history',
			routing: { request: { method: 'GET' }, send: { preSend: [paymentPreSend('list')] } },
		},
		{
			name: 'Reverse',
			value: 'reverse',
			action: 'Reverse a payment',
			description: 'Cancel a payment with a counter-entry. The original stays in the history.',
			routing: { request: { method: 'POST' }, send: { preSend: [paymentPreSend('reverse')] } },
		},
		{
			name: 'Settle',
			value: 'settle',
			action: 'Settle the open balance',
			description: 'Record a payment for the whole open balance',
			routing: { request: { method: 'POST' }, send: { preSend: [paymentPreSend('settle')] } },
		},
	],
};

export const paymentFields: INodeProperties[] = [
	{
		displayName: 'Record Type',
		name: 'paymentRecordType',
		type: 'options',
		default: 'invoice',
		options: [
			{ name: 'Accounting Entry', value: 'accounting' },
			{ name: 'Invoice', value: 'invoice' },
		],
		displayOptions: { show: paymentResource },
		description: 'Whether the payments belong to an invoice or to a revenue or expense booking',
	},
	{
		...idLocator({
			name: 'paymentInvoiceId',
			displayName: 'Invoice',
			description: 'The invoice to use',
			searchListMethod: 'searchDocuments',
		}),
		displayOptions: { show: { ...paymentResource, paymentRecordType: ['invoice'] } },
	},
	{
		...idLocator({
			name: 'paymentAccountingId',
			displayName: 'Accounting Entry',
			description: 'The booking to use',
			searchListMethod: 'searchAccounting',
		}),
		displayOptions: { show: { ...paymentResource, paymentRecordType: ['accounting'] } },
	},
	{
		displayName: 'Payment ID',
		name: 'paymentId',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'e.g. Pm3kR8sQ2a',
		displayOptions: when(['reverse', 'correct']),
		description: 'ID of the payment from Get. Use legacy for the full payment of a record from before individual payments.',
	},
	{
		displayName: 'Amount',
		name: 'paymentAmount',
		type: 'number',
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
		required: true,
		displayOptions: when(['add', 'correct']),
		description: 'Amount in the record currency, for example 595.00. It must not exceed the open balance.',
	},
	{
		displayName: 'Method',
		name: 'paymentMethod',
		type: 'options',
		default: 'transfer',
		required: true,
		options: methods,
		displayOptions: when(['add', 'correct']),
		description: 'How the money was paid',
	},
	{
		displayName: 'Method',
		name: 'settleMethod',
		type: 'options',
		default: '',
		options: [{ name: 'Not Specified', value: '' }, ...methods],
		displayOptions: when(['settle']),
		description: 'How the money was paid',
	},
	{
		displayName: 'Payment Date',
		name: 'paymentDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: when(writeOperations),
		description: 'Day of the payment, or of the reversal',
	},
	{
		displayName: 'Expected Version',
		name: 'expectedVersion',
		type: 'number',
		typeOptions: { minValue: 0 },
		default: 0,
		required: true,
		displayOptions: when(writeOperations),
		description:
			'The Version field returned by Get, mapped from that step. 0 for a record without individual payments. If the payments changed since, BillMore refuses the request instead of recording against an old state.',
	},
	{
		displayName: 'Options',
		name: 'paymentOptions',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: when(writeOperations),
		options: [
			{
				displayName: 'Note',
				name: 'note',
				type: 'string',
				default: '',
				description:
					'Optional note, up to 500 characters. Stored with the payment but never returned, since notes can be confidential.',
			},
			{
				displayName: 'Operation ID',
				name: 'operationId',
				type: 'string',
				default: '',
				placeholder: 'e.g. 1b4e28ba-2fa1-41d2-883f-0016d3cca427',
				description:
					'A UUID for this payment action. Repeating a request with the same ID never records it twice. Leave empty to get a new ID on every run.',
			},
		],
	},
];
