import type {
	IDataObject,
	IExecuteFunctions,
	IExecuteSingleFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
	IPollFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

import { BASE_URL, LIST_CAP, PAGE_SIZE } from './constants';
import { describeBillmoreError } from './errors';

export type BillmoreContext =
	| IHookFunctions
	| IExecuteFunctions
	| IExecuteSingleFunctions
	| ILoadOptionsFunctions
	| IPollFunctions;

export interface BillmorePage<T> {
	results: T[];
	total: number;
	limit: number;
	skip: number;
	hasMore: boolean;
}

interface HttpFailure {
	statusCode?: number;
	message?: string;
	error?: unknown;
	body?: unknown;
	response?: { status?: number; data?: unknown };
	cause?: HttpFailure;
}

/**
 * Calls the BillMore API with the credential on this node.
 * A failed response becomes an n8n error with the API text and a short
 * note on how to fix it.
 */
export async function billmoreApiRequest<T = IDataObject>(
	this: BillmoreContext,
	method: IHttpRequestMethods,
	path: string,
	query: IDataObject = {},
	body?: IDataObject,
): Promise<T> {
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(this, 'billmoreApi', {
			method,
			url: `${BASE_URL}${path}`,
			qs: cleanQuery(query),
			...(body !== undefined ? { body } : {}),
			json: true,
		})) as T;
	} catch (error) {
		throw toNodeError(this, error);
	}
}

/**
 * Loads every page of a list endpoint. Stops at 500 items.
 * `limit` and `skip` in `query` are replaced by the pager.
 */
export async function billmoreGetAll<T extends IDataObject>(
	this: BillmoreContext,
	path: string,
	query: IDataObject = {},
): Promise<T[]> {
	const items: T[] = [];
	let skip = 0;
	const filters: IDataObject = { ...query };
	delete filters.limit;
	delete filters.skip;

	while (items.length < LIST_CAP) {
		const page = await billmoreApiRequest.call(this, 'GET', path, {
			...filters,
			limit: PAGE_SIZE,
			skip,
		}) as BillmorePage<T>;
		const batch = page.results ?? [];
		items.push(...batch);
		if (!page.hasMore || batch.length === 0) break;
		skip += batch.length;
	}

	return items.slice(0, LIST_CAP);
}

function cleanQuery(query: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(query).filter(([, value]) => value !== undefined && value !== ''),
	);
}

function toNodeError(context: BillmoreContext, error: unknown): NodeApiError {
	const failure = error as HttpFailure;
	const data =
		(error instanceof NodeApiError ? error.context?.data : undefined) ??
		failure.response?.data ??
		failure.body ??
		failure.cause?.response?.data;
	const httpCode =
		error instanceof NodeApiError && error.httpCode
			? error.httpCode
			: statusFrom(failure);
	const statusCode = httpCode ? Number(httpCode) : undefined;
	const apiMessage = readApiMessage(data);
	const described = describeBillmoreError(
		Number.isFinite(statusCode) ? statusCode : undefined,
		apiMessage,
	);

	// Pass a plain object. n8n returns an existing NodeApiError unchanged,
	// which would drop the how-to-fix text.
	return new NodeApiError(context.getNode(), { message: described.message } as JsonObject, {
		message: described.message,
		description: described.description,
		httpCode,
	});
}

function statusFrom(failure: HttpFailure): string | undefined {
	const status =
		failure.statusCode ??
		failure.response?.status ??
		failure.cause?.statusCode ??
		failure.cause?.response?.status;
	return status ? String(status) : undefined;
}

function readApiMessage(value: unknown): string | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const record = value as Record<string, unknown>;
	if (typeof record.error === 'string' && record.error.trim()) return record.error;
	if (typeof record.message === 'string' && record.message.trim()) return record.message;
	return undefined;
}
