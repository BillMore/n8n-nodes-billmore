/**
 * The optional Idempotency Key of every operation that creates or records
 * something: Create of a document, contact, product or accounting entry, and
 * the payment writes (Add, Settle, Reverse, Correct). It is sent as the
 * `Idempotency-Key` request header, never in the body. BillMore then answers
 * a repeated request with the result of the first one instead of doing it a
 * second time. Without a key the request is sent as before. The node has no
 * other duplicate protection; a new operation of this kind gets this field.
 */

import type { IHttpRequestOptions, INodeProperties } from 'n8n-workflow';

export const IDEMPOTENCY_HEADER = 'Idempotency-Key';

/** Option for Additional Fields on Create. */
export const idempotencyKeyField: INodeProperties = {
	displayName: 'Idempotency Key',
	name: 'idempotencyKey',
	type: 'string',
	default: '',
	placeholder: 'e.g. order-4711',
	description:
		'A key of your choice with up to 255 characters, for example the ID of the record in the source system. If the node runs again with the same key and the same data, BillMore returns the record created the first time instead of a duplicate. The same key with other data is refused. Keys are remembered for 24 hours.',
};

/** Option for Options on the payment writes. The same field; BillMore keeps payment keys for good. */
export const paymentIdempotencyKeyField: INodeProperties = {
	...idempotencyKeyField,
	placeholder: 'e.g. bank-tx-4711',
	description:
		'A key of your choice with up to 255 characters, for example the ID of the bank transaction together with the record ID. If the node runs again with the same key and the same data, BillMore records the payment action only once. The same key with other data is refused. Payment keys are remembered permanently.',
};

/** The header for a key, or undefined when the field is empty. A number from an expression counts as its text. */
export function idempotencyHeaders(value: unknown): Record<string, string> | undefined {
	const key =
		typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
	return key ? { [IDEMPOTENCY_HEADER]: key } : undefined;
}

/** Adds the header to a request when the user set a key. Other headers are kept. */
export function withIdempotencyKey(requestOptions: IHttpRequestOptions, value: unknown): IHttpRequestOptions {
	const headers = idempotencyHeaders(value);
	if (headers) requestOptions.headers = { ...(requestOptions.headers ?? {}), ...headers };
	return requestOptions;
}
