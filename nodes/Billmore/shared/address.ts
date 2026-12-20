/**
 * The address of a contact, and of a client typed into a document, has one of
 * two formats: three free lines (`address1..3`), or street, postal code, and
 * city (`addressMode: structured`). BillMore prints and exports only the
 * format the record is in, so the form asks for the format with a picker and
 * shows the address fields of that format only. The same file holds the
 * electronic address of e-invoices, which contacts and typed clients share.
 */

import type { INodeProperties } from 'n8n-workflow';

export type AddressFormat = 'lines' | 'structured';

export const ADDRESS_LINE_KEYS = ['address1', 'address2', 'address3'] as const;
export const STRUCTURED_ADDRESS_KEYS = ['street', 'zip', 'city', 'addressAddition'] as const;

/** Choices of an address format picker. Update Contact adds "keep" of its own. */
export const addressFormatOptions = [
	{ name: 'Address Lines', value: 'lines' },
	{ name: 'Structured', value: 'structured' },
];

/** The format a picker value stands for, or undefined for anything else (such as "keep"). */
export function addressFormat(value: unknown): AddressFormat | undefined {
	return value === 'lines' || value === 'structured' ? value : undefined;
}

/**
 * Shows a field of a collection only while the picker has this format.
 * `picker` is the name of the picker on the top level of the form.
 */
export function forAddressFormat(picker: string, format: AddressFormat): INodeProperties['displayOptions'] {
	return { show: { [`/${picker}`]: [format] } };
}

/** Street, postal code, city, and addition, shown while the picker is on Structured. */
export function structuredAddressFields(picker: string): Record<
	(typeof STRUCTURED_ADDRESS_KEYS)[number],
	INodeProperties
> {
	const field = (displayName: string, name: string, description: string, placeholder?: string): INodeProperties => ({
		displayName,
		name,
		type: 'string',
		default: '',
		description,
		...(placeholder ? { placeholder } : {}),
		displayOptions: forAddressFormat(picker, 'structured'),
	});
	return {
		addressAddition: field('Address Addition', 'addressAddition', 'Extra address line, for example c/o, building, or floor'),
		city: field('City', 'city', 'City of the address', 'e.g. Berlin'),
		street: field('Street', 'street', 'Street and house number', 'e.g. Musterstraße 1'),
		zip: field('Postal Code', 'zip', 'Postal code of the address', 'e.g. 10115'),
	};
}

const electronicAddressSchemes = [
	{ name: 'Austrian VAT ID (9914)', value: '9914' },
	{ name: 'DUNS (0060)', value: '0060' },
	{ name: 'Email (EM)', value: 'EM' },
	{ name: 'German VAT ID (9930)', value: '9930' },
	{ name: 'GLN (0088)', value: '0088' },
	{ name: 'Leitweg-ID (0204)', value: '0204' },
];

/** Scheme and value of the electronic address, kept together as one field. */
export const electronicAddressField: INodeProperties = {
	displayName: 'Electronic Address',
	name: 'electronicAddress',
	type: 'fixedCollection',
	placeholder: 'Add Electronic Address',
	default: {},
	description:
		'Address that receives e-invoices, with its scheme. Without one, BillMore uses the email address.',
	options: [
		{
			displayName: 'Address',
			name: 'address',
			values: [
				{
					displayName: 'Scheme',
					name: 'scheme',
					type: 'options',
					default: 'EM',
					options: electronicAddressSchemes,
					description: 'Kind of electronic address',
				},
				{
					displayName: 'Value',
					name: 'value',
					type: 'string',
					default: '',
					placeholder: 'e.g. 04011000-12345-34',
					description: 'The address itself, for example the Leitweg-ID',
				},
			],
		},
	],
};

/**
 * `{ scheme, value }` for the API from the Electronic Address field, or
 * undefined when it has no value. Without a scheme the address counts as an
 * email address, which is also what the form starts with.
 */
export function electronicAddressBody(field: unknown): { scheme: string; value: string } | undefined {
	if (!field || typeof field !== 'object') return undefined;
	const address = (field as { address?: { scheme?: unknown; value?: unknown } }).address;
	if (!address || typeof address !== 'object') return undefined;
	const value = typeof address.value === 'string' ? address.value.trim() : '';
	if (!value) return undefined;
	const scheme = typeof address.scheme === 'string' && address.scheme.trim() ? address.scheme.trim() : 'EM';
	return { scheme, value };
}
