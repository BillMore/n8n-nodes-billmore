import type { INodeProperties } from 'n8n-workflow';

type SearchMethod = 'searchContacts' | 'searchDocuments' | 'searchProducts' | 'searchAccounting';

/**
 * A field that lets the user pick a record from the API or paste its ID.
 * Operations add this to their parameters.
 */
export function idLocator(options: {
	name: string;
	displayName: string;
	description: string;
	searchListMethod: SearchMethod;
	required?: boolean;
}): INodeProperties {
	return {
		displayName: options.displayName,
		name: options.name,
		type: 'resourceLocator',
		default: { mode: 'list', value: '' },
		required: options.required ?? true,
		description: options.description,
		modes: [
			{
				displayName: 'From list',
				name: 'list',
				type: 'list',
				typeOptions: {
					searchListMethod: options.searchListMethod,
					searchable: true,
				},
			},
			{
				displayName: 'By ID',
				name: 'id',
				type: 'string',
				placeholder: 'e.g. abc123',
			},
		],
	};
}
