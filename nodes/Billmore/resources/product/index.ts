import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

import { asCollection } from '../../shared/collection';
import { idempotencyKeyField, withIdempotencyKey } from '../../shared/idempotency';
import { idLocator, recordUrl, type RecordPath } from '../../shared/locators';
import { listBillmore } from '../../shared/list';
import { buildProductBody, createProductInput, updateProductInput } from './body';

const productResource = { resource: ['product'] };

const productPath: RecordPath = { parameter: 'productId', base: '/products', label: 'product' };

function when(
	operation: string[],
	extra: Record<string, Array<string | boolean>> = {},
): INodeProperties['displayOptions'] {
	return { show: { ...productResource, operation, ...extra } };
}

const createPriceModes = [
	{ name: 'Gross Price', value: 'gross' },
	{ name: 'Net Price', value: 'net' },
	{ name: 'No Price', value: '' },
];

const updatePriceModes = [
	{ name: 'Gross Price', value: 'gross' },
	{ name: 'Keep Current Price', value: '' },
	{ name: 'Net Price', value: 'net' },
];

export const productOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'getAll',
	displayOptions: { show: productResource },
	options: [
		{
			name: 'Create',
			value: 'create',
			action: 'Create a product',
			description: 'Create a product you can put on documents',
			routing: {
				request: { method: 'POST', url: '/products' },
				send: { preSend: [createPreSend] },
			},
		},
		{
			name: 'Delete',
			value: 'delete',
			action: 'Delete a product',
			description: 'Delete a product',
			routing: {
				request: { method: 'DELETE' },
				send: { preSend: [recordUrl(productPath)] },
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
			action: 'Get a product',
			description: 'Get one product',
			routing: {
				request: { method: 'GET' },
				send: { preSend: [recordUrl(productPath)] },
			},
		},
		{
			name: 'Get Many',
			value: 'getAll',
			action: 'Get many products',
			description: 'List products',
			routing: {
				request: { method: 'GET', url: '/products' },
				send: { paginate: true },
				operations: { pagination: listProducts },
			},
		},
		{
			name: 'Update',
			value: 'update',
			action: 'Update a product',
			description: 'Change a product. Only the fields you fill in are sent.',
			routing: {
				request: { method: 'PATCH' },
				send: { preSend: [recordUrl(productPath), updatePreSend] },
			},
		},
	],
};

export const productFields: INodeProperties[] = [
	{
		...idLocator({
			name: 'productId',
			displayName: 'Product',
			description: 'The product to use',
			searchListMethod: 'searchProducts',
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
			show: { resource: ['product'], operation: ['getAll'], returnAll: [false] },
		},
	},
	textField('Title', 'title', 'Name of the product', {
		required: true,
		displayOptions: when(['create']),
	}),
	{
		displayName: 'Price',
		name: 'priceMode',
		type: 'options',
		default: '',
		options: createPriceModes,
		displayOptions: when(['create']),
		description: 'Send either a net price or a gross price, or no price',
	},
	{
		displayName: 'Price',
		name: 'updatePriceMode',
		type: 'options',
		default: '',
		options: updatePriceModes,
		displayOptions: when(['update']),
		description: 'Leave this on keep current price to leave the stored price unchanged',
	},
	numberField('Net Price', 'productNetPrice', 'Price without VAT', when(['create'], { priceMode: ['net'] })),
	numberField(
		'Net Price',
		'updateProductNetPrice',
		'Price without VAT',
		when(['update'], { updatePriceMode: ['net'] }),
	),
	numberField(
		'Gross Price',
		'productGrossPrice',
		'Price including VAT',
		when(['create'], { priceMode: ['gross'] }),
	),
	numberField(
		'Gross Price',
		'updateProductGrossPrice',
		'Price including VAT',
		when(['update'], { updatePriceMode: ['gross'] }),
	),
	numberField(
		'VAT Rate',
		'productVatRate',
		'VAT percentage, for example 19. A gross price needs this rate.',
		when(['create'], { priceMode: ['net', 'gross'] }),
	),
	{
		displayName: 'Change VAT Rate',
		name: 'updateChangeVatRate',
		type: 'boolean',
		default: false,
		displayOptions: when(['update'], { updatePriceMode: ['net', 'gross'] }),
		description: 'Whether to send a new VAT rate. When off, the stored VAT rate is kept.',
	},
	numberField(
		'VAT Rate',
		'updateProductVatRate',
		'VAT percentage, for example 19',
		when(['update'], { updatePriceMode: ['net', 'gross'], updateChangeVatRate: [true] }),
	),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['create']),
		options: [
			textField('Barcode', 'barcode', 'Barcode or SKU'),
			idempotencyKeyField,
			textField('Item Description', 'title2', 'Second line under the product name'),
			notesField(false),
			textField('Unit', 'unit', 'Unit of the quantity, for example h or pcs', { placeholder: 'e.g. h' }),
		],
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: when(['update']),
		options: [
			textField('Barcode', 'barcode', 'Barcode or SKU'),
			{
				displayName: 'Clear Fields',
				name: 'clearFields',
				type: 'multiOptions',
				default: [],
				options: [
					{ name: 'Barcode', value: 'barcode' },
					{ name: 'Item Description', value: 'title2' },
					{ name: 'Notes', value: 'notes' },
					{ name: 'Unit', value: 'unit' },
				],
				description:
					'Fields to empty on the product. A value set in Update Fields for the same field is ignored. The title and the price stay.',
			},
			textField('Item Description', 'title2', 'Second line under the product name'),
			notesField(true),
			textField('Title', 'title', 'New name of the product'),
			textField('Unit', 'unit', 'Unit of the quantity, for example h or pcs', { placeholder: 'e.g. h' }),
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

function numberField(
	displayName: string,
	name: string,
	description: string,
	displayOptions: INodeProperties['displayOptions'],
): INodeProperties {
	return {
		displayName,
		name,
		type: 'number',
		default: 0,
		required: true,
		displayOptions,
		description,
	};
}

async function createPreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const priceMode = this.getNodeParameter('priceMode', '') as string;
	const additionalFields = asCollection(this.getNodeParameter('additionalFields', {}));
	const input = createProductInput(
		{
			title: this.getNodeParameter('title', '') as string,
			priceMode,
			netPrice: priceMode === 'net' ? this.getNodeParameter('productNetPrice', 0) : undefined,
			grossPrice: priceMode === 'gross' ? this.getNodeParameter('productGrossPrice', 0) : undefined,
			vatRate:
				priceMode === 'net' || priceMode === 'gross'
					? this.getNodeParameter('productVatRate', 0)
					: undefined,
		},
		additionalFields,
	);
	const body = buildProductBody(input);
	if (!body.title) {
		throw new NodeOperationError(this.getNode(), 'Enter the product title');
	}
	requestOptions.body = body;
	return withIdempotencyKey(requestOptions, additionalFields.idempotencyKey);
}

async function updatePreSend(
	this: IExecuteSingleFunctions,
	requestOptions: IHttpRequestOptions,
): Promise<IHttpRequestOptions> {
	const priceMode = this.getNodeParameter('updatePriceMode', '') as string;
	const changeVatRate =
		(priceMode === 'net' || priceMode === 'gross') &&
		(this.getNodeParameter('updateChangeVatRate', false) as boolean);
	const input = updateProductInput(
		{
			priceMode,
			netPrice: priceMode === 'net' ? this.getNodeParameter('updateProductNetPrice', 0) : undefined,
			grossPrice: priceMode === 'gross' ? this.getNodeParameter('updateProductGrossPrice', 0) : undefined,
			vatRate: changeVatRate ? this.getNodeParameter('updateProductVatRate', 0) : undefined,
		},
		asCollection(this.getNodeParameter('updateFields', {})),
	);
	requestOptions.body = buildProductBody(input);
	return requestOptions;
}

async function listProducts(this: IExecuteSingleFunctions) {
	return listBillmore.call(this, '/products', {});
}
