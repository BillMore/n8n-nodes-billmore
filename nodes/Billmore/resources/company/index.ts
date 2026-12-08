import { type INodeProperties } from 'n8n-workflow';

export const companyOperations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	default: 'get',
	displayOptions: { show: { resource: ['company'] } },
	options: [
		{
			name: 'Get',
			value: 'get',
			action: 'Get the company',
			description: 'Get the company profile, tax numbers, and VAT settings',
			routing: {
				request: { method: 'GET', url: '/company' },
			},
		},
		{
			name: 'Get Usage',
			value: 'getUsage',
			action: 'Get company usage',
			description: 'Get how many documents this company can still create',
			routing: {
				request: { method: 'GET', url: '/usage' },
			},
		},
	],
};
