import type {
	IDataObject,
	ILoadOptionsFunctions,
	INodeListSearchItems,
	INodeListSearchResult,
} from 'n8n-workflow';

import { LIST_CAP, PAGE_SIZE } from '../shared/constants';
import { billmoreApiRequest, billmoreGetAll, type BillmorePage } from '../shared/transport';

interface NamedItem extends IDataObject {
	id?: string;
	name?: string;
	clientNumber?: string;
	number?: string;
	type?: string;
	clientName?: string;
	title?: string;
	date?: string;
	documentNumber?: string;
}

/**
 * Fills a "From list" picker. With no search text, returns one page and
 * asks n8n for the next, up to 500 items. With search text, loads those
 * 500 and keeps the ones whose label contains the text. Contacts, products
 * and bookings cannot be searched on the API.
 */
async function searchCollection(
	this: ILoadOptionsFunctions,
	path: string,
	filter: string | undefined,
	paginationToken: string | undefined,
	labelOf: (item: NamedItem) => string,
): Promise<INodeListSearchResult> {
	if (filter?.trim()) {
		const items = await billmoreGetAll.call(this, path);
		const needle = filter.trim().toLowerCase();
		const results = items
			.map((item) => toSearchItem(item as NamedItem, labelOf))
			.filter((item) => item.name.toLowerCase().includes(needle));
		return { results };
	}

	const skip = paginationToken ? Number(paginationToken) : 0;
	if (!Number.isFinite(skip) || skip >= LIST_CAP) return { results: [] };

	const page = (await billmoreApiRequest.call(this, 'GET', path, {
		limit: PAGE_SIZE,
		skip,
	})) as BillmorePage<NamedItem>;
	const batch = page.results ?? [];
	const next = skip + batch.length;

	return {
		results: batch.map((item) => toSearchItem(item, labelOf)),
		paginationToken: page.hasMore && next < LIST_CAP ? String(next) : undefined,
	};
}

function toSearchItem(item: NamedItem, labelOf: (item: NamedItem) => string): INodeListSearchItems {
	return {
		name: labelOf(item) || item.id || '',
		value: item.id ?? '',
	};
}

export function searchContacts(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchCollection.call(this, '/contacts', filter, paginationToken, (item) =>
		item.clientNumber ? `${item.name} (${item.clientNumber})` : (item.name ?? ''),
	);
}

export function searchDocuments(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchCollection.call(this, '/documents', filter, paginationToken, (item) => {
		const who = item.clientName || item.type || '';
		return item.number ? `${item.number}${who ? ` · ${who}` : ''}` : who;
	});
}

export function searchProducts(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchCollection.call(this, '/products', filter, paginationToken, (item) => item.title ?? '');
}

export function searchAccounting(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	return searchCollection.call(this, '/accounting', filter, paginationToken, (item) => {
		const parts = [item.date, item.type, item.documentNumber].filter(Boolean);
		return parts.join(' · ');
	});
}
