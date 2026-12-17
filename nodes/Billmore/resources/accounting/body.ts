/**
 * Builds the JSON body for creating or updating a booking.
 * The currency mode is not sent. Foreign currency is sent as one group,
 * or as null when the user removes it.
 * Position amounts stay in the company currency.
 */

import { calendarDate } from '../../shared/calendar-date';
import { collectionList, collectionText, type CollectionValues } from '../../shared/collection';

export interface AccountingBody {
	[key: string]: unknown;
}

export interface AccountingPosition {
	reference: string;
	amount: number;
	taxRate?: number;
	account?: number;
	reverseChargeRate?: number;
	reverseChargeBase?: number;
}

export interface AccountingInput {
	type?: string;
	date?: string;
	documentNumber?: string;
	paymentStatus?: string;
	paidDate?: string;
	clearPaidDate?: boolean;
	dueDate?: string;
	serviceDate?: string;
	clientId?: unknown;
	priceLayout?: string;
	positions?: unknown;
	currencyMode?: string;
	foreignAmount?: unknown;
	foreignCurrencyCode?: string;
	foreignAmountSource?: string;
	foreignRate?: unknown;
	foreignRateDate?: string;
	clearFields?: string[];
}

/** `null` removes the stored value. A paid date and the foreign currency have their own controls. */
const CLEARABLE = new Set(['documentNumber', 'dueDate', 'serviceDate', 'clientId']);

type ForeignForm = Pick<
	AccountingInput,
	'currencyMode' | 'foreignAmount' | 'foreignCurrencyCode' | 'foreignAmountSource' | 'foreignRate' | 'foreignRateDate'
>;

/** Top-level create fields: the required ones, and the pickers with the fields they show. */
export type AccountingCreateForm = ForeignForm &
	Pick<AccountingInput, 'type' | 'date' | 'paymentStatus' | 'paidDate' | 'priceLayout' | 'positions'>;

/** Top-level update fields: the pickers with the fields they show. */
export type AccountingUpdateForm = ForeignForm &
	Pick<AccountingInput, 'paymentStatus' | 'paidDate' | 'clearPaidDate'>;

export function createAccountingInput(
	form: AccountingCreateForm,
	additionalFields: CollectionValues,
): AccountingInput {
	return {
		...form,
		...sharedAccountingFields(additionalFields),
	};
}

export function updateAccountingInput(
	form: AccountingUpdateForm,
	updateFields: CollectionValues,
): AccountingInput {
	return {
		...form,
		...sharedAccountingFields(updateFields),
		date: collectionText(updateFields.date),
		priceLayout: collectionText(updateFields.priceLayout),
		positions: updateFields.positions,
		clearFields: collectionList(updateFields.clearFields),
	};
}

function sharedAccountingFields(fields: CollectionValues) {
	return {
		clientId: fields.clientId,
		documentNumber: collectionText(fields.documentNumber),
		dueDate: collectionText(fields.dueDate),
		serviceDate: collectionText(fields.serviceDate),
	};
}

export function buildAccountingBody(input: AccountingInput): AccountingBody {
	const body: AccountingBody = {};
	if (input.type === 'revenue' || input.type === 'expense') body.type = input.type;

	const date = calendarDate(input.date);
	if (date) body.date = date;
	assignText(body, 'documentNumber', input.documentNumber);

	if (input.paymentStatus === 'paid') {
		body.paid = true;
		const paidDate = calendarDate(input.paidDate);
		if (paidDate) body.paidDate = paidDate;
	} else if (input.paymentStatus === 'unpaid') {
		body.paid = false;
		if (input.clearPaidDate) body.paidDate = null;
	}

	const dueDate = calendarDate(input.dueDate);
	if (dueDate) body.dueDate = dueDate;
	const serviceDate = calendarDate(input.serviceDate);
	if (serviceDate) body.serviceDate = serviceDate;

	const clientId = locatorId(input.clientId);
	if (clientId) body.clientId = clientId;
	if (input.priceLayout === 'gross' || input.priceLayout === 'net') {
		body.priceLayout = input.priceLayout;
	}

	const positions = positionsFrom(input.positions);
	if (positions.length) body.positions = positions;

	if (input.currencyMode === 'remove') {
		body.foreignCurrency = null;
	} else if (input.currencyMode === 'foreign') {
		const foreignCurrency = foreignCurrencyFrom(input);
		if (foreignCurrency) body.foreignCurrency = foreignCurrency;
	}

	for (const field of input.clearFields ?? []) {
		if (CLEARABLE.has(field)) body[field] = null;
	}
	return body;
}

export function positionsFrom(value: unknown): AccountingPosition[] {
	const rows = collectionRows(value, 'position');
	const positions: AccountingPosition[] = [];
	for (const row of rows) {
		const reference = typeof row.reference === 'string' ? row.reference.trim() : '';
		const amount = asNumber(row.amount) ?? 0;
		const taxRate = asNumber(row.taxRate);
		const account = asNumber(row.account);
		const blank = !reference && amount === 0 && (taxRate === undefined || taxRate === 0) && !account;
		if (blank) continue;
		const position: AccountingPosition = { reference, amount };
		if (taxRate !== undefined) position.taxRate = taxRate;
		if (account) position.account = Math.trunc(account);
		// § 13b: 0 means not set, so BillMore keeps a stored rate on an unchanged line.
		// The base always equals the amount of the 0 % line.
		const reverseChargeRate = asNumber(row.reverseChargeRate);
		if (reverseChargeRate !== undefined && reverseChargeRate > 0) {
			position.reverseChargeRate = reverseChargeRate;
			position.reverseChargeBase = amount;
		}
		positions.push(position);
	}
	return positions;
}

function foreignCurrencyFrom(input: AccountingInput): AccountingBody | undefined {
	const amount = asNumber(input.foreignAmount);
	const currency = input.foreignCurrencyCode?.trim().toUpperCase();
	const amountSource = input.foreignAmountSource;
	if (amount === undefined || !currency || (amountSource !== 'estimate' && amountSource !== 'bank')) {
		return undefined;
	}
	const foreign: AccountingBody = { amount, currency, amountSource };
	const rate = asNumber(input.foreignRate);
	if (rate !== undefined && rate > 0) foreign.rate = rate;
	const rateDate = calendarDate(input.foreignRateDate);
	if (rateDate) foreign.rateDate = rateDate;
	return foreign;
}

function collectionRows(value: unknown, key: string): Array<Record<string, unknown>> {
	if (!value || typeof value !== 'object') return [];
	const rows = (value as Record<string, unknown>)[key];
	if (!Array.isArray(rows)) return [];
	return rows.filter((row) => row && typeof row === 'object') as Array<Record<string, unknown>>;
}

function assignText(body: AccountingBody, key: string, value: string | undefined): void {
	if (typeof value === 'string' && value.trim()) body[key] = value.trim();
}

function locatorId(value: unknown): string | undefined {
	if (typeof value === 'string' && value.trim()) return value.trim();
	if (value && typeof value === 'object' && 'value' in value) {
		const inner = (value as { value?: unknown }).value;
		if (typeof inner === 'string' && inner.trim()) return inner.trim();
	}
	return undefined;
}

function asNumber(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim() !== '') {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return undefined;
}
