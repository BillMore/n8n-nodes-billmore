const test = require('node:test');
const assert = require('node:assert/strict');

const { buildPaymentRequest, toMinorUnits } = require('../dist/nodes/Billmore/resources/payment/body.js');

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
	assert.deepEqual(buildPaymentRequest({ action: 'list', recordType: 'invoice', recordId: ' doc1 ' }), { url: '/documents/doc1/payments' });
	assert.deepEqual(buildPaymentRequest({ action: 'list', recordType: 'accounting', recordId: 'acc1' }), { url: '/accounting/acc1/payments' });
	assert.ok(buildPaymentRequest({ action: 'list', recordType: 'contact', recordId: 'x' }).error);
	assert.ok(buildPaymentRequest({ action: 'list', recordType: 'invoice', recordId: '..' }).error);
});

test('add sends amount, method, day and note', () => {
	const request = buildPaymentRequest({
		action: 'add', recordType: 'invoice', recordId: 'doc1', amount: 595, method: 'transfer',
		date: '2026-12-15T10:00:00.000+01:00', note: ' Rate 1 ',
	});
	assert.deepEqual(request, {
		url: '/documents/doc1/payments',
		body: { date: '2026-12-15', action: 'add', amountMinor: 59500, method: 'transfer', note: 'Rate 1' },
	});
});

test('a write needs nothing but the payment: the body has no version, operation id or key', () => {
	const settle = buildPaymentRequest({ action: 'settle', recordType: 'accounting', recordId: 'acc1', method: '', date: '2027-01-10' });
	assert.deepEqual(settle.body, { date: '2027-01-10', action: 'settle' });
	// Values left over in a workflow saved with 1.2.0, and the key (a request header), are not sent in the body
	const stored = buildPaymentRequest({
		action: 'settle', recordType: 'invoice', recordId: 'doc1', date: '2027-01-10',
		expectedVersion: 3, operationId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', idempotencyKey: 'bank-tx-4711',
	});
	assert.deepEqual(stored.body, { date: '2027-01-10', action: 'settle' });
});

test('reverse and correct address the payment', () => {
	const reverse = buildPaymentRequest({
		action: 'reverse', recordType: 'invoice', recordId: 'doc1', paymentId: 'legacy', method: 'cash', date: '2027-01-11',
	});
	assert.equal(reverse.url, '/documents/doc1/payments/legacy/reverse');
	assert.deepEqual(reverse.body, { date: '2027-01-11' });

	const correct = buildPaymentRequest({
		action: 'correct', recordType: 'accounting', recordId: 'acc1', paymentId: 'p1', amount: 500, method: 'card', date: '2027-01-11',
	});
	assert.equal(correct.url, '/accounting/acc1/payments/p1/correct');
	assert.deepEqual(correct.body, { date: '2027-01-11', amountMinor: 50000, method: 'card' });
});

test('missing or invalid input stops before a request', () => {
	const base = { action: 'add', recordType: 'invoice', recordId: 'doc1', amount: 10, method: 'cash', date: '2026-12-15' };
	assert.match(buildPaymentRequest({ ...base, date: '' }).error, /payment date/);
	assert.match(buildPaymentRequest({ ...base, amount: 0 }).error, /amount/);
	assert.match(buildPaymentRequest({ ...base, method: '' }).error, /method/);
	assert.match(buildPaymentRequest({ ...base, action: 'reverse', paymentId: 'a/b' }).error, /payment ID/);
});
