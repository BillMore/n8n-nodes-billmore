/**
 * Builds the JSON body for creating or updating a contact.
 * Empty fields are left out, so an update only changes what the user filled in.
 * Custom fields are sent only when the user added at least one pair.
 * Sending them replaces the custom fields already stored on the contact.
 */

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
	customFields?: unknown;
	clearFields?: string[];
}

/** Empty string clears a stored text field. `{}` replaces the custom fields with none. */
const CLEARABLE = new Set<string>([
	'address1',
	'address2',
	'address3',
	'clientNumber',
	'contactPerson',
	'countryCode',
	'creditorNumber',
	'debtorNumber',
	'email',
	'iban',
	'name2',
	'notes',
	'phone',
	'taxNumber',
	'vatRegulation',
	'customFields',
]);

const TEXT_KEYS = [
	'type',
	'name',
	'name2',
	'clientNumber',
	'address1',
	'address2',
	'address3',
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
] as const;

/** Keys of Additional Fields and Update Fields that map one to one onto the input. */
const COLLECTION_TEXT_KEYS = [
	'name2',
	'clientNumber',
	'address1',
	'address2',
	'address3',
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
] as const;

export function createContactInput(
	form: { type?: string; name?: string },
	additionalFields: CollectionValues,
): ContactInput {
	return { type: form.type, name: form.name, ...contactFieldsFrom(additionalFields) };
}

export function updateContactInput(updateFields: CollectionValues): ContactInput {
	return {
		type: collectionText(updateFields.type),
		name: collectionText(updateFields.name),
		...contactFieldsFrom(updateFields),
		clearFields: collectionList(updateFields.clearFields),
	};
}

function contactFieldsFrom(fields: CollectionValues): ContactInput {
	const input: ContactInput = {};
	for (const key of COLLECTION_TEXT_KEYS) input[key] = collectionText(fields[key]);
	input.customFields = fields.customFields;
	return input;
}

export function buildContactBody(input: ContactInput): ContactBody {
	const body: ContactBody = {};
	for (const key of TEXT_KEYS) {
		const value = input[key];
		if (typeof value === 'string' && value.trim()) body[key] = value.trim();
	}
	const customFields = customFieldMap(input.customFields);
	if (customFields) body.customFields = customFields;

	for (const field of input.clearFields ?? []) {
		if (!CLEARABLE.has(field)) continue;
		body[field] = field === 'customFields' ? {} : '';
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
