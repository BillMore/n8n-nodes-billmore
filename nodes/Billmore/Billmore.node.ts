import { NodeConnectionTypes, type INodeType, type INodeTypeDescription } from 'n8n-workflow';
import {
	searchAccounting,
	searchContacts,
	searchDocuments,
	searchProducts,
} from './listSearch/search';
import { accountingFields, accountingOperations } from './resources/accounting';
import { companyOperations } from './resources/company';
import { contactFields, contactOperations } from './resources/contact';
import { documentFields, documentOperations } from './resources/document';
import { paymentFields, paymentOperations } from './resources/payment';
import { productFields, productOperations } from './resources/product';
import { BASE_URL } from './shared/constants';

export class Billmore implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'BillMore',
		name: 'billmore',
		icon: { light: 'file:billmore.svg', dark: 'file:billmore.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Interact with the BillMore invoicing API',
		defaults: {
			name: 'BillMore',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'billmoreApi', required: true }],
		requestDefaults: {
			baseURL: BASE_URL,
			headers: {
				Accept: 'application/json',
				'Content-Type': 'application/json',
			},
		},
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				description: 'The kind of BillMore data to use',
				options: [
					{
						name: 'Accounting',
						value: 'accounting',
						description: 'Revenue and expense bookings, including receipt files',
					},
					{
						name: 'Company',
						value: 'company',
						description: 'Company profile and how many documents are left',
					},
					{
						name: 'Contact',
						value: 'contact',
						description: 'Customers, suppliers, and other contacts',
					},
					{
						name: 'Document',
						value: 'document',
						description: 'Invoices, estimates, and the other document types',
					},
					{
						name: 'Payment',
						value: 'payment',
						description: 'Payments of an invoice or booking: partial payments, reversals, corrections',
					},
					{
						name: 'Product',
						value: 'product',
						description: 'Items you put on documents',
					},
				],
				default: 'document',
			},
			accountingOperations,
			companyOperations,
			contactOperations,
			documentOperations,
			paymentOperations,
			productOperations,
			...accountingFields,
			...contactFields,
			...documentFields,
			...paymentFields,
			...productFields,
		],
	};

	methods = {
		listSearch: {
			searchContacts,
			searchDocuments,
			searchProducts,
			searchAccounting,
		},
	};
}
