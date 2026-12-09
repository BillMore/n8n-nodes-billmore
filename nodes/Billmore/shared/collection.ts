/**
 * Values of a collection parameter such as Additional Fields or Update Fields.
 * A key is only present when the user added that field.
 */
export type CollectionValues = Record<string, unknown>;

export function asCollection(value: unknown): CollectionValues {
	return value && typeof value === 'object' && !Array.isArray(value) ? (value as CollectionValues) : {};
}

export function collectionText(value: unknown): string | undefined {
	return typeof value === 'string' ? value : undefined;
}

/**
 * A switch inside a collection. n8n turns the text "true" into `true` for a
 * top-level switch but not inside a collection, so an expression that returns
 * text is read here the same way.
 */
export function collectionFlag(value: unknown): boolean {
	return value === true || (typeof value === 'string' && value.trim().toLowerCase() === 'true');
}

export function collectionList(value: unknown): string[] {
	return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}
