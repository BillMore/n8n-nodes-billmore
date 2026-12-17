const test = require('node:test');
const assert = require('node:assert/strict');

const { buildPaymentRequest, toMinorUnits } = require('../dist/nodes/Billmore/resources/payment/body.js');

const OP_ID = '1b4e28ba-2fa1-41d2-883f-0016d3cca427';
const newId = () => 'generated-id';

test('amounts are sent as integer cents', () => {
	assert.equal(toMinorUnits(595), 59500);
	assert.equal(toMinorUnits('595.5'), 59550);
	assert.equal(toMinorUnits(0.1 + 0.2), 30);
	assert.equal(toMinorUnits(1190.01), 119001);
	assert.equal(toMinorUnits(0), undefined);
	assert.equal(toMinorUnits(-5), undefined);
	assert.equal(toMinorUnits(1.005), undefined, 'more than two decimals is refused');
	assert.equal(toMinorUnits('abc'), undefined);
});

test('get payments of an invoice or a booking', () => {
	assert.deepEqual(buildPaymentRequest({ action: 'list', recordType: 'invoice', recordId: ' doc1 ' }, newId), { url: '/documents/doc1/payments' });
	assert.deepEqual(buildPaymentRequest({ action: 'list', recordType: 'accounting', recordId: 'acc1' }, newId), { url: '/accounting/acc1/payments' });
	assert.ok(buildPaymentRequest({ action: 'list', recordType: 'contact', recordId: 'x' }, newId).error);
	assert.ok(buildPaymentRequest({ action: 'list', recordType: 'invoice', recordId: '..' }, newId).error);
});

test('add sends amount, method, day, version and the given operation id', () => {
	const request = buildPaymentRequest({
		action: 'add', recordType: 'invoice', recordId: 'doc1', amount: 595, method: 'transfer',
		date: '2026-12-15T10:00:00.000+01:00', expectedVersion: 0, operationId: OP_ID, note: ' Rate 1 ',
	}, newId);
	assert.deepEqual(request, {
		url: '/documents/doc1/payments',
		body: { date: '2026-12-15', expectedVersion: 0, operationId: OP_ID, action: 'add', amountMinor: 59500, method: 'transfer', note: 'Rate 1' },
	});
});

test('settle has no amount; an empty operation id gets a new one', () => {
	const request = buildPaymentRequest({
		action: 'settle', recordType: 'accounting', recordId: 'acc1', method: '', date: '2027-01-10', expectedVersion: '3',
	}, newId);
	assert.deepEqual(request.body, { date: '2027-01-10', expectedVersion: 3, operationId: 'generated-id', action: 'settle' });
});

test('reverse and correct address the payment', () => {
	const reverse = buildPaymentRequest({
		action: 'reverse', recordType: 'invoice', recordId: 'doc1', paymentId: 'legacy', method: 'cash', date: '2027-01-11', expectedVersion: 2, operationId: OP_ID,
	}, newId);
	assert.equal(reverse.url, '/documents/doc1/payments/legacy/reverse');
	assert.deepEqual(reverse.body, { date: '2027-01-11', expectedVersion: 2, operationId: OP_ID });

	const correct = buildPaymentRequest({
		action: 'correct', recordType: 'accounting', recordId: 'acc1', paymentId: 'p1', amount: 500, method: 'card', date: '2027-01-11', expectedVersion: 2, operationId: OP_ID,
	}, newId);
	assert.equal(correct.url, '/accounting/acc1/payments/p1/correct');
	assert.deepEqual(correct.body, { date: '2027-01-11', expectedVersion: 2, operationId: OP_ID, amountMinor: 50000, method: 'card' });
});

test('missing or invalid input stops before a request', () => {
	const base = { action: 'add', recordType: 'invoice', recordId: 'doc1', amount: 10, method: 'cash', date: '2026-12-15', expectedVersion: 0 };
	assert.match(buildPaymentRequest({ ...base, date: '' }, newId).error, /payment date/);
	assert.match(buildPaymentRequest({ ...base, expectedVersion: -1 }, newId).error, /Expected Version/);
	assert.match(buildPaymentRequest({ ...base, expectedVersion: 1.5 }, newId).error, /Expected Version/);
	assert.match(buildPaymentRequest({ ...base, amount: 0 }, newId).error, /amount/);
	assert.match(buildPaymentRequest({ ...base, method: '' }, newId).error, /method/);
	assert.match(buildPaymentRequest({ ...base, operationId: 'not-a-uuid' }, newId).error, /UUID/);
	assert.match(buildPaymentRequest({ ...base, operationId: '00000000-0000-0000-0000-000000000000' }, newId).error, /UUID/, 'the server refuses the nil UUID');
	assert.match(buildPaymentRequest({ ...base, operationId: '1b4e28ba-2fa1-41d2-c83f-0016d3cca427' }, newId).error, /UUID/, 'variant c is refused by the server');
	assert.match(buildPaymentRequest({ ...base, action: 'reverse', paymentId: 'a/b' }, newId).error, /payment ID/);
});
