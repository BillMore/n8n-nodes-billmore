const test = require('node:test');
const assert = require('node:assert/strict');

const { pickNewItems, triggerSettings } = require('../dist/nodes/Billmore/trigger/filter.js');

test('trigger options default to any document type and 10 items', () => {
	assert.deepEqual(triggerSettings('document', {}), { documentType: '', maxItems: 10 });
});

test('trigger options are read from the Options collection', () => {
	assert.deepEqual(triggerSettings('document', { documentType: 'invoice', maxItems: 25 }), {
		documentType: 'invoice',
		maxItems: 25,
	});
});

test('document type counts only for the document event', () => {
	assert.deepEqual(triggerSettings('contact', { documentType: 'invoice', maxItems: '7' }), {
		documentType: '',
		maxItems: 7,
	});
});

test('max items becomes a whole number from 1 to 100', () => {
	assert.equal(triggerSettings('document', { maxItems: 500 }).maxItems, 100);
	assert.equal(triggerSettings('document', { maxItems: 0 }).maxItems, 1);
	assert.equal(triggerSettings('document', { maxItems: 3.7 }).maxItems, 3);
	assert.equal(triggerSettings('document', { maxItems: 'abc' }).maxItems, 10);
	assert.equal(triggerSettings('document', { maxItems: '' }).maxItems, 10);
});

const newestFirst = [
	{ id: 'c', createdAt: '2026-03-03T00:00:00.000Z' },
	{ id: 'b', createdAt: '2026-03-02T00:00:00.000Z' },
	{ id: 'a', createdAt: '2026-03-01T00:00:00.000Z' },
];

test('the first check only remembers the newest item', () => {
	const result = pickNewItems(newestFirst, undefined, { manual: false, limit: 10 });
	assert.deepEqual(result.emit, []);
	assert.equal(result.cursor.lastCreatedAt, '2026-03-03T00:00:00.000Z');
	assert.deepEqual(result.cursor.idsAtLastCreatedAt, ['c']);
});

test('a manual test returns the newest item and does not move the cursor', () => {
	const result = pickNewItems(newestFirst, undefined, { manual: true, limit: 10 });
	assert.equal(result.emit[0].id, 'c');
	assert.equal(result.cursor, undefined);
});

test('later checks send the oldest new items first, up to the limit', () => {
	const cursor = { lastCreatedAt: '2026-03-03T00:00:00.000Z', idsAtLastCreatedAt: ['c'] };
	const items = [
		{ id: 'e', createdAt: '2026-03-05T00:00:00.000Z' },
		{ id: 'd', createdAt: '2026-03-04T00:00:00.000Z' },
		{ id: 'c', createdAt: '2026-03-03T00:00:00.000Z' },
	];
	const first = pickNewItems(items, cursor, { manual: false, limit: 1 });
	assert.deepEqual(first.emit.map((item) => item.id), ['d']);
	const second = pickNewItems(items, first.cursor, { manual: false, limit: 10 });
	assert.deepEqual(second.emit.map((item) => item.id), ['e']);
});

test('items created at the same time are remembered by id', () => {
	const cursor = { lastCreatedAt: '2026-03-03T00:00:00.000Z', idsAtLastCreatedAt: ['a'] };
	const items = [
		{ id: 'c', createdAt: '2026-03-03T00:00:00.000Z' },
		{ id: 'b', createdAt: '2026-03-03T00:00:00.000Z' },
		{ id: 'a', createdAt: '2026-03-03T00:00:00.000Z' },
	];
	const first = pickNewItems(items, cursor, { manual: false, limit: 1 });
	assert.equal(first.emit.length, 1);
	assert.ok(first.cursor.idsAtLastCreatedAt.includes('a'));
	assert.ok(first.cursor.idsAtLastCreatedAt.includes(first.emit[0].id));

	const second = pickNewItems(items, first.cursor, { manual: false, limit: 10 });
	const sent = second.emit.map((item) => item.id);
	assert.ok(!sent.includes('a'));
	assert.ok(!sent.includes(first.emit[0].id));
	assert.equal(sent.length, 1);
});

test('an empty first check remembers the current time', () => {
	const result = pickNewItems([], undefined, {
		manual: false,
		limit: 10,
		now: '2026-04-01T00:00:00.000Z',
	});
	assert.deepEqual(result.emit, []);
	assert.equal(result.cursor.lastCreatedAt, '2026-04-01T00:00:00.000Z');
	assert.deepEqual(result.cursor.idsAtLastCreatedAt, []);
});
