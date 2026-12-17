/**
 * Builds the path and JSON body of a payment request (`/documents/{id}/payments`
 * or `/accounting/{id}/payments`). Amounts are entered in the currency and sent
 * as integer cents. An empty operation id gets a new one from `newId`; only an
 * id the user keeps makes a re-run safe.
 */

import { calendarDate } from '../../shared/calendar-date';

export type PaymentAction = 'list' | 'add' | 'settle' | 'reverse' | 'correct';

export const PAYMENT_METHODS = ['transfer', 'cash', 'card', 'other'];

const RECORD_BASES: Record<string, string> = { invoice: '/documents', accounting: '/accounting' };
// The server accepts RFC 4122 UUIDs only: version 1 to 8, variant 8, 9, a or b
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface PaymentInput {
	action: PaymentAction;
	recordType: string;
	recordId: string;
	paymentId?: string;
	amount?: unknown;
	method?: string;
	date?: unknown;
	note?: string;
	expectedVersion?: unknown;
	operationId?: string;
}

export interface PaymentRequest {
	url: string;
	body?: Record<string, unknown>;
}

/** Currency amount → cents, or undefined when it is not a positive amount with at most two decimals. */
export function toMinorUnits(value: unknown): number | undefined {
	const amount = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
	if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return undefined;
	const cents = Math.round(Number((amount * 100).toFixed(6)));
	if (Math.abs(cents - amount * 100) > 1e-6 || !Number.isSafeInteger(cents)) return undefined;
	return cents;
}

export function buildPaymentRequest(input: PaymentInput, newId: () => string): PaymentRequest | { error: string } {
	const base = RECORD_BASES[input.recordType];
	if (!base) return { error: 'Choose Invoice or Accounting Entry' };
	const recordId = input.recordId.trim();
	if (!recordId || recordId === '.' || recordId === '..') return { error: 'Choose the record or enter its ID' };
	let url = `${base}/${encodeURIComponent(recordId)}/payments`;
	if (input.action === 'list') return { url };

	if (input.action === 'reverse' || input.action === 'correct') {
		const paymentId = (input.paymentId ?? '').trim();
		if (!/^[A-Za-z0-9]{1,32}$/.test(paymentId)) return { error: 'Enter the payment ID from Get Payments' };
		url += `/${paymentId}/${input.action}`;
	}

	const date = calendarDate(input.date);
	if (!date) return { error: 'Enter the payment date' };
	const expectedVersion = typeof input.expectedVersion === 'string' && input.expectedVersion.trim() !== ''
		? Number(input.expectedVersion)
		: input.expectedVersion;
	if (typeof expectedVersion !== 'number' || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0) {
		return { error: 'Enter the Version from Get Payments as Expected Version' };
	}
	const given = (input.operationId ?? '').trim();
	if (given && !UUID_RE.test(given)) return { error: 'Operation ID must be a UUID' };

	const body: Record<string, unknown> = { date, expectedVersion, operationId: given || newId() };
	if (input.action === 'add' || input.action === 'settle') body.action = input.action;
	if (input.action === 'add' || input.action === 'correct') {
		const amountMinor = toMinorUnits(input.amount);
		if (amountMinor === undefined) return { error: 'Enter an amount greater than 0 with at most two decimals' };
		body.amountMinor = amountMinor;
		if (!PAYMENT_METHODS.includes(input.method ?? '')) return { error: 'Choose the payment method' };
	}
	if (input.action !== 'reverse' && PAYMENT_METHODS.includes(input.method ?? '')) body.method = input.method;
	const note = input.note?.trim();
	if (note) body.note = note;
	return { url, body };
}
