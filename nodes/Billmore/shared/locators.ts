import {
	NodeOperationError,
	type IExecuteSingleFunctions,
	type IHttpRequestOptions,
	type INodeProperties,
} from 'n8n-workflow';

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

export interface RecordPath {
	parameter: string;
	base: string;
	label: string;
	suffix?: string;
}

/**
 * Path of one record, such as `/documents/abc123/send`. Never put the ID into
 * a routing URL with `toPathSegment`: n8n before 2.39 does not have it and
 * renders it as an empty string, so Get on `/documents/` returned the list.
 */
export function recordPath(context: IExecuteSingleFunctions, path: RecordPath): string {
	const value = context.getNodeParameter(path.parameter, '', { extractValue: true });
	const id = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
	if (!id || id === '.' || id === '..') {
		throw new NodeOperationError(context.getNode(), `Choose the ${path.label} or enter its ID`);
	}
	return `${path.base}/${encodeURIComponent(id)}${path.suffix ?? ''}`;
}

export function recordUrl(path: RecordPath) {
	return async function (
		this: IExecuteSingleFunctions,
		requestOptions: IHttpRequestOptions,
	): Promise<IHttpRequestOptions> {
		requestOptions.url = recordPath(this, path);
		return requestOptions;
	};
}
