const test = require('node:test');
const assert = require('node:assert/strict');

const { buildAccountingBody } = require('../dist/nodes/Billmore/resources/accounting/body.js');

const onePosition = {
	position: [{ reference: 'Phone', amount: 50, taxRate: 19, account: 6805 }, { reference: '  ', amount: 0, taxRate: 0, account: 0 }],
};

test('new unpaid booking does not send a paid date', () => {
	const body = buildAccountingBody({
		type: 'expense',
		date: '2026-10-26T00:00:00.000Z',
		paymentStatus: 'unpaid',
		priceLayout: 'gross',
		positions: onePosition,
		clientId: { mode: 'id', value: 'contact1' },
	});
	assert.equal(body.paid, false);
	assert.equal(body.paidDate, undefined);
	assert.equal(body.date, '2026-10-26');
	assert.equal(body.clientId, 'contact1');
	assert.deepEqual(body.positions, [{ reference: 'Phone', amount: 50, taxRate: 19, account: 6805 }]);
	assert.equal(body.positions[0].chart, undefined);
});

test('marking a booking not paid clears the paid date', () => {
	const body = buildAccountingBody({
		paymentStatus: 'unpaid',
		clearPaidDate: true,
		currencyMode: 'remove',
	});
	assert.equal(body.paid, false);
	assert.equal(body.paidDate, null);
	assert.equal(body.foreignCurrency, null);
	assert.equal(body.currencyMode, undefined);
});

test('foreign currency is one group and a zero rate is left out', () => {
	const body = buildAccountingBody({
		currencyMode: 'foreign',
		foreignAmount: 40,
		foreignCurrencyCode: 'usd',
		foreignAmountSource: 'bank',
		foreignRate: 0,
		foreignRateDate: '',
	});
	assert.deepEqual(body.foreignCurrency, { amount: 40, currency: 'USD', amountSource: 'bank' });
});

test('a foreign rate and its date are sent together when the rate is set', () => {
	const body = buildAccountingBody({
		currencyMode: 'foreign',
		foreignAmount: 40,
		foreignCurrencyCode: 'USD',
		foreignAmountSource: 'estimate',
		foreignRate: 1.08,
		foreignRateDate: '2026-10-26T00:00:00.000Z',
	});
	assert.equal(body.foreignCurrency.rate, 1.08);
	assert.equal(body.foreignCurrency.rateDate, '2026-10-26');
});

test('booking update clears the chosen fields and ignores their values', () => {
	const body = buildAccountingBody({
		documentNumber: 'RE-1',
		dueDate: '2026-11-01',
		clientId: { value: 'contact1' },
		clearFields: ['documentNumber', 'dueDate', 'serviceDate', 'clientId', 'date'],
	});
	assert.deepEqual(body, {
		documentNumber: null,
		dueDate: null,
		serviceDate: null,
		clientId: null,
	});
});

test('a kept booking field is left out of the update', () => {
	const body = buildAccountingBody({
		paymentStatus: '',
		currencyMode: '',
		priceLayout: '',
		positions: {},
	});
	assert.deepEqual(body, {});
});
