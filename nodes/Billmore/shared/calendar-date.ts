/**
 * The day (YYYY-MM-DD) of a date field, or `undefined` when there is none.
 *
 * n8n hands a top-level date field over as text, except when an expression
 * such as `{{ $now }}` returns a Luxon DateTime: then the node gets that
 * object. Inside a collection the same expression arrives as text. Both are
 * read here, so a date works the same in either place.
 */
export function calendarDate(value: unknown): string | undefined {
	return dayOf(dateText(value));
}

function dateText(value: unknown): unknown {
	if (value instanceof Date) {
		// A JavaScript date has no time zone of its own, so the day is the UTC day.
		return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
	}
	if (value && typeof value === 'object' && 'toISODate' in value) {
		// Luxon DateTime: the day in the time zone the date carries.
		const { toISODate } = value as { toISODate: unknown };
		return typeof toISODate === 'function' ? toISODate.call(value) : undefined;
	}
	return value;
}

function dayOf(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length < 10) return undefined;
	const day = value.slice(0, 10);
	return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
}
