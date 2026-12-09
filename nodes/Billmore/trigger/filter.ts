/**
 * Decides which polled items are new.
 * The API returns the newest item first. This sends the oldest new items
 * first, and only as many as the limit, so the rest are still new next time.
 * Items that share a createdAt are remembered by id, so one of them is not
 * sent twice and the other is not skipped.
 */

export interface TriggerCursor {
	lastCreatedAt: string;
	idsAtLastCreatedAt: string[];
}

export interface Stamped {
	id?: unknown;
	createdAt?: unknown;
}

export interface PickOptions {
	/** A manual test returns the newest item and does not move the cursor. */
	manual: boolean;
	/** How many new items to return from this check. */
	limit: number;
	/** Used when the list is empty on the first check. */
	now?: string;
}

export interface PickResult<T> {
	emit: T[];
	cursor?: TriggerCursor;
}

interface Row<T> {
	item: T;
	id: string;
	time: number;
	createdAt: string;
}

export function pickNewItems<T extends Stamped>(
	items: T[],
	cursor: TriggerCursor | undefined,
	options: PickOptions,
): PickResult<T> {
	const rows = uniqueRows(items);
	const limit = clampLimit(options.limit);

	if (options.manual) {
		const newest = [...rows].sort(newestFirst)[0];
		return { emit: newest ? [newest.item] : [] };
	}

	if (!cursor?.lastCreatedAt || Number.isNaN(Date.parse(cursor.lastCreatedAt))) {
		if (!rows.length) {
			return {
				emit: [],
				cursor: {
					lastCreatedAt: options.now ?? new Date().toISOString(),
					idsAtLastCreatedAt: [],
				},
			};
		}
		const newestTime = Math.max(...rows.map((row) => row.time));
		return {
			emit: [],
			cursor: {
				lastCreatedAt: rows.find((row) => row.time === newestTime)?.createdAt ?? rows[0].createdAt,
				idsAtLastCreatedAt: rows.filter((row) => row.time === newestTime).map((row) => row.id),
			},
		};
	}

	const cursorTime = Date.parse(cursor.lastCreatedAt);
	const known = new Set(cursor.idsAtLastCreatedAt);
	const fresh = rows
		.filter((row) => row.time > cursorTime || (row.time === cursorTime && !known.has(row.id)))
		.sort(oldestFirst);
	const chosen = fresh.slice(0, limit);
	if (!chosen.length) return { emit: [] };

	const last = chosen[chosen.length - 1];
	let ids = chosen.filter((row) => row.time === last.time).map((row) => row.id);
	if (last.time === cursorTime) {
		ids = [...new Set([...cursor.idsAtLastCreatedAt, ...ids])];
	}
	return {
		emit: chosen.map((row) => row.item),
		cursor: { lastCreatedAt: last.createdAt, idsAtLastCreatedAt: ids },
	};
}

export interface TriggerSettings {
	/** Empty means any document type. */
	documentType: string;
	maxItems: number;
}

/** Reads the trigger's Options collection. Document Type counts only for the document event. */
export function triggerSettings(event: string, options: Record<string, unknown>): TriggerSettings {
	const documentType =
		event === 'document' && typeof options.documentType === 'string' ? options.documentType : '';
	const raw = options.maxItems;
	const maxItems =
		typeof raw === 'number' ? raw : typeof raw === 'string' && raw.trim() ? Number(raw) : Number.NaN;
	return { documentType, maxItems: clampLimit(maxItems) };
}

/** True when this item was created after the cursor, or at the same time with a new id. */
export function isAfterCursor(item: Stamped, cursor: TriggerCursor): boolean {
	const row = toRow(item);
	if (!row) return false;
	const cursorTime = Date.parse(cursor.lastCreatedAt);
	if (Number.isNaN(cursorTime)) return false;
	if (row.time > cursorTime) return true;
	if (row.time < cursorTime) return false;
	return !cursor.idsAtLastCreatedAt.includes(row.id);
}

function uniqueRows<T extends Stamped>(items: T[]): Array<Row<T>> {
	const byId = new Map<string, Row<T>>();
	for (const item of items) {
		const row = toRow(item);
		if (!row || byId.has(row.id)) continue;
		byId.set(row.id, row);
	}
	return [...byId.values()];
}

function toRow<T extends Stamped>(item: T): Row<T> | undefined {
	if (typeof item.id !== 'string' || !item.id.trim()) return undefined;
	if (typeof item.createdAt !== 'string') return undefined;
	const time = Date.parse(item.createdAt);
	if (Number.isNaN(time)) return undefined;
	return { item, id: item.id, time, createdAt: item.createdAt };
}

function newestFirst<T>(a: Row<T>, b: Row<T>): number {
	return b.time - a.time || b.id.localeCompare(a.id);
}

function oldestFirst<T>(a: Row<T>, b: Row<T>): number {
	return a.time - b.time || a.id.localeCompare(b.id);
}

function clampLimit(limit: number): number {
	if (!Number.isFinite(limit)) return 10;
	return Math.min(100, Math.max(1, Math.floor(limit)));
}
