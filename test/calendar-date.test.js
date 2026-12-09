const test = require('node:test');
const assert = require('node:assert/strict');

const { calendarDate } = require('../dist/nodes/Billmore/shared/calendar-date.js');
const { buildCreateDocumentBody, createDocumentInput } = require('../dist/nodes/Billmore/resources/document/body.js');
const { buildAccountingBody } = require('../dist/nodes/Billmore/resources/accounting/body.js');

/** What `{{ $now }}` hands a top-level date field: an object that prints its own day. */
function dateTime(day, valid = true) {
	return { isValid: valid, toISODate: () => (valid ? day : null), toISO: () => `${day}T08:30:00.000+01:00` };
}

test('text keeps its first ten characters when they are a day', () => {
	assert.equal(calendarDate('2026-12-09'), '2026-12-09');
	assert.equal(calendarDate('2026-12-09T00:00:00.000Z'), '2026-12-09');
	assert.equal(calendarDate('2026-12-09T23:30:00.000-05:00'), '2026-12-09');
});

test('a DateTime from an expression gives the day in its own time zone', () => {
	assert.equal(calendarDate(dateTime('2026-12-08')), '2026-12-08');
	assert.equal(calendarDate(dateTime('2026-12-08', false)), undefined);
});

test('a JavaScript date gives its UTC day', () => {
	assert.equal(calendarDate(new Date('2026-12-09T00:30:00.000+01:00')), '2026-12-08');
	assert.equal(calendarDate(new Date('nonsense')), undefined);
});

test('anything else is no date', () => {
	for (const value of ['', '09.12.2026', '2026-12', 1796083200000, null, undefined, {}, { toISODate: 'x' }]) {
		assert.equal(calendarDate(value), undefined, JSON.stringify(value));
	}
});

test('document and booking bodies read a DateTime like text', () => {
	const document = buildCreateDocumentBody(
		createDocumentInput(
			{
				type: 'invoice',
				clientMode: 'none',
				lines: { line: [{ lineType: 'item', title: 'Work', quantity: 1, vatRate: 19, priceMode: 'net', netPrice: 100 }] },
				dateMode: 'set',
				date: dateTime('2026-12-08'),
				serviceDateMode: 'set',
				serviceDate: dateTime('2026-12-01'),
				serviceDateType: 'service-period',
				serviceDateEnd: dateTime('2026-12-07'),
				paidMode: 'paid',
				paidDate: dateTime('2026-12-09'),
			},
			{},
		),
	);
	assert.equal(document.date, '2026-12-08');
	assert.equal(document.serviceDate, '2026-12-01');
	assert.equal(document.serviceDateEnd, '2026-12-07');
	assert.equal(document.paidDate, '2026-12-09');

	const booking = buildAccountingBody({
		type: 'expense',
		date: dateTime('2026-12-08'),
		paymentStatus: 'paid',
		paidDate: dateTime('2026-12-09'),
	});
	assert.equal(booking.date, '2026-12-08');
	assert.equal(booking.paidDate, '2026-12-09');
});
