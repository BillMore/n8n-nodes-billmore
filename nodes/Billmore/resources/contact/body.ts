/**
 * Builds the JSON body for creating or updating a contact.
 * Empty fields are left out, so an update only changes what the user filled in.
 * Custom fields are sent only when the user added at least one pair.
 * Sending them replaces the custom fields already stored on the contact.
 *
 * The address has a format (shared/address.ts), and only the fields of the
 * chosen format are sent, whatever a saved workflow still holds of the other:
 * - Create: Address Lines sends the lines and no format, as the node did
 *   before it had the picker. Structured sends `addressMode: structured`.
 * - Update: Keep sends no address field. Address Lines and Structured send
 *   the format also when no address field is filled in.
 * Clear Fields does not follow the picker: emptying a field is its own choice.
 */

import {
	ADDRESS_LINE_KEYS,
	STRUCTURED_ADDRESS_KEYS,
	addressFormat,
	electronicAddressBody,
	type AddressFormat,
} from '../../shared/address';
import { collectionList, collectionText, type CollectionValues } from '../../shared/collection';

export interface ContactBody {
	[key: string]: unknown;
}

export interface ContactInput {
	type?: string;
	name?: string;
	name2?: string;
	clientNumber?: string;
	address1?: string;
	address2?: string;
	address3?: string;
	street?: string;
	zip?: string;
	city?: string;
	addressAddition?: string;
	/** Which address fields are sent. Without it, the lines. */
	addressFields?: AddressFormat | 'none';
	/** Sent as `addressMode` when set. */
	addressMode?: AddressFormat;
	countryCode?: string;
	contactPerson?: string;
	email?: string;
	phone?: string;
	taxNumber?: string;
	iban?: string;
	creditorNumber?: string;
	debtorNumber?: string;
	vatRegulation?: string;
	notes?: string;
	buyerReference?: string;
	defaultExportType?: string;
	/** Value of the Electronic Address field: `{ address: { scheme, value } }`. */
	electronicAddress?: unknown;
	customFields?: unknown;
	clearFields?: string[];
}

/**
 * Empty string clears a stored text field. `{}` replaces the custom fields
 * with none. The fields of NULL_CLEARED are removed with `null`.
 */
const CLEARABLE = new Set<string>([
	'address1',
	'address2',
	'address3',
	'addressAddition',
	'buyerReference',
	'city',
	'clientNumber',
	'contactPerson',
	'countryCode',
	'creditorNumber',
	'debtorNumber',
	'defaultExportType',
	'electronicAddress',
	'email',
	'iban',
	'name2',
	'notes',
	'phone',
	'street',
	'taxNumber',
	'vatRegulation',
	'zip',
	'customFields',
]);

const NULL_CLEARED = new Set<string>(['defaultExportType', 'electronicAddress']);

/** Text fields that do not belong to the address. */
const TEXT_KEYS = [
	'type',
	'name',
	'name2',
	'clientNumber',
	'countryCode',
	'contactPerson',
	'email',
	'phone',
	'taxNumber',
	'iban',
	'creditorNumber',
	'debtorNumber',
	'vatRegulation',
	'notes',
	'buyerReference',
	'defaultExportType',
] as const;

/** Keys of Additional Fields and Update Fields that map one to one onto the input. */
const COLLECTION_TEXT_KEYS = [
	'name2',
	'clientNumber',
	'address1',
	'address2',
	'address3',
	'street',
	'zip',
	'city',
	'addressAddition',
	'countryCode',
	'contactPerson',
	'email',
	'phone',
	'taxNumber',
	'iban',
	'creditorNumber',
	'debtorNumber',
	'vatRegulation',
	'notes',
	'buyerReference',
	'defaultExportType',
] as const;

/** `addressMode` is the value of the Address Format picker: `lines` or `structured`. */
export function createContactInput(
	form: { type?: string; name?: string; addressMode?: string },
	additionalFields: CollectionValues,
): ContactInput {
	const structured = addressFormat(form.addressMode) === 'structured';
	return {
		type: form.type,
		name: form.name,
		...contactFieldsFrom(additionalFields),
		addressFields: structured ? 'structured' : 'lines',
		addressMode: structured ? 'structured' : undefined,
	};
}

/** `addressMode` is the value of the Address Format picker: `keep`, `lines` or `structured`. */
export function updateContactInput(
	updateFields: CollectionValues,
	form: { addressMode?: string } = {},
): ContactInput {
	const format = addressFormat(form.addressMode);
	return {
		type: collectionText(updateFields.type),
		name: collectionText(updateFields.name),
		...contactFieldsFrom(updateFields),
		addressFields: format ?? 'none',
		addressMode: format,
		clearFields: collectionList(updateFields.clearFields),
	};
}

function contactFieldsFrom(fields: CollectionValues): ContactInput {
	const input: ContactInput = {};
	for (const key of COLLECTION_TEXT_KEYS) input[key] = collectionText(fields[key]);
	input.electronicAddress = fields.electronicAddress;
	input.customFields = fields.customFields;
	return input;
}

export function buildContactBody(input: ContactInput): ContactBody {
	const body: ContactBody = {};
	const addressFields = input.addressFields ?? 'lines';
	const addressKeys =
		addressFields === 'lines' ? ADDRESS_LINE_KEYS : addressFields === 'structured' ? STRUCTURED_ADDRESS_KEYS : [];
	for (const key of [...TEXT_KEYS, ...addressKeys]) {
		const value = input[key];
		if (typeof value === 'string' && value.trim()) body[key] = value.trim();
	}
	if (input.addressMode) body.addressMode = input.addressMode;
	const electronicAddress = electronicAddressBody(input.electronicAddress);
	if (electronicAddress) body.electronicAddress = electronicAddress;
	const customFields = customFieldMap(input.customFields);
	if (customFields) body.customFields = customFields;

	for (const field of input.clearFields ?? []) {
		if (!CLEARABLE.has(field)) continue;
		body[field] = field === 'customFields' ? {} : NULL_CLEARED.has(field) ? null : '';
	}
	return body;
}

function customFieldMap(value: unknown): Record<string, string> | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const rows = (value as { field?: Array<{ key?: string; value?: string }> }).field;
	if (!Array.isArray(rows)) return undefined;
	const out: Record<string, string> = {};
	for (const row of rows) {
		const key = row?.key?.trim();
		if (!key) continue;
		out[key] = typeof row.value === 'string' ? row.value : '';
	}
	return Object.keys(out).length ? out : undefined;
}
