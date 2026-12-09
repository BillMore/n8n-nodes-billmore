/**
 * Builds the JSON body for creating or updating a product.
 * Net and gross are never sent together. No price mode means no price is sent.
 */

import { collectionList, collectionText, type CollectionValues } from '../../shared/collection';

export interface ProductBody {
	[key: string]: unknown;
}

export interface ProductInput {
	title?: string;
	title2?: string;
	priceMode?: string;
	netPrice?: unknown;
	grossPrice?: unknown;
	vatRate?: unknown;
	unit?: string;
	barcode?: string;
	notes?: string;
	clearFields?: string[];
}

const CLEARABLE = new Set(['title2', 'unit', 'barcode', 'notes']);

/** Top-level price fields: the picker and the values it shows. */
export type ProductPriceForm = Pick<ProductInput, 'priceMode' | 'netPrice' | 'grossPrice' | 'vatRate'>;

export function createProductInput(
	form: ProductPriceForm & { title?: string },
	additionalFields: CollectionValues,
): ProductInput {
	return {
		title: form.title,
		priceMode: form.priceMode,
		netPrice: form.netPrice,
		grossPrice: form.grossPrice,
		vatRate: form.vatRate,
		...productFieldsFrom(additionalFields),
	};
}

export function updateProductInput(form: ProductPriceForm, updateFields: CollectionValues): ProductInput {
	return {
		title: collectionText(updateFields.title),
		priceMode: form.priceMode,
		netPrice: form.netPrice,
		grossPrice: form.grossPrice,
		vatRate: form.vatRate,
		...productFieldsFrom(updateFields),
		clearFields: collectionList(updateFields.clearFields),
	};
}

function productFieldsFrom(fields: CollectionValues): ProductInput {
	return {
		title2: collectionText(fields.title2),
		unit: collectionText(fields.unit),
		barcode: collectionText(fields.barcode),
		notes: collectionText(fields.notes),
	};
}

export function buildProductBody(input: ProductInput): ProductBody {
	const body: ProductBody = {};
	assignText(body, 'title', input.title);
	assignText(body, 'title2', input.title2);
	assignText(body, 'unit', input.unit);
	assignText(body, 'barcode', input.barcode);
	assignText(body, 'notes', input.notes);

	if (input.priceMode === 'net') {
		body.netPrice = asNumber(input.netPrice) ?? 0;
		const vatRate = asNumber(input.vatRate);
		if (vatRate !== undefined) body.vatRate = vatRate;
	} else if (input.priceMode === 'gross') {
		body.grossPrice = asNumber(input.grossPrice) ?? 0;
		const vatRate = asNumber(input.vatRate);
		if (vatRate !== undefined) body.vatRate = vatRate;
	}

	for (const field of input.clearFields ?? []) {
		if (CLEARABLE.has(field)) body[field] = '';
	}
	return body;
}

function assignText(body: ProductBody, key: string, value: string | undefined): void {
	if (typeof value === 'string' && value.trim()) body[key] = value.trim();
}

function asNumber(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim() !== '') {
		const parsed = Number(value);
		if (Number.isFinite(parsed)) return parsed;
	}
	return undefined;
}
