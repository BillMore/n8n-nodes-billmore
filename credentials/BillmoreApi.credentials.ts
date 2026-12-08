import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class BillmoreApi implements ICredentialType {
	name = 'billmoreApi';

	displayName = 'BillMore API';

	icon: Icon = { light: 'file:billmore.svg', dark: 'file:billmore.svg' };

	documentationUrl = 'https://api-docs.billmore.com';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			description:
				'Create a key in the BillMore app under Extensions, then API. One key belongs to one company. It is shown only once.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			url: 'https://api.billmore.com/v1/health',
			method: 'GET',
		},
	};
}
