export const BASE_URL = 'https://api.billmore.com/v1';

/** API maximum page size. */
export const PAGE_SIZE = 100;

/**
 * How many items a picker or "return all" will load.
 * Five pages stays well under the 5,000 requests per day limit on an API key.
 */
export const LIST_CAP = 500;

/**
 * How far back a trigger check reads to find every item since the last check.
 * Only a backlog, such as a contact import, needs more than one page.
 */
export const TRIGGER_SCAN_CAP = 5000;

/** Receipt upload limit. The API rejects anything larger with 413. */
export const RECEIPT_MAX_BYTES = 4 * 1024 * 1024;
