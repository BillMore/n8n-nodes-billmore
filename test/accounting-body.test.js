const test = require('node:test');
const assert = require('node:assert/strict');

const {
	buildAccountingBody,
	createAccountingInput,
	updateAccountingInput,
} = require('../dist/nodes/Billmore/resources/accounting/body.js');

const onePosition = {
	position: [{ reference: 'Phone', amount: 50, taxRate: 19, account: 6805 }, { reference: '  ', amount: 0, taxRate: 0, account: 0 }],
};

const createForm = {
	type: 'expense',
	date: '2026-10-26T00:00:00.000Z',
	paymentStatus: 'paid',
	paidDate: '2026-10-27T00:00:00.000Z',
	priceLayout: 'net',
	positions: onePosition,
	currencyMode: '',
};

test('create booking sends every field from Additional Fields', () => {
	const body = buildAccountingBody(
		createAccountingInput(createForm, {
			clientId: { __rl: true, mode: 'list', value: 'contact1' },
			documentNumber: 'RE-100',
			dueDate: '2026-11-09T00:00:00.000Z',
			serviceDate: '2026-10-20T00:00:00.000Z',
			somethingElse: 'ignored',
		}),
	);
	assert.deepEqual(body, {
		type: 'expense',
		date: '2026-10-26',
		documentNumber: 'RE-100',
		paid: true,
		paidDate: '2026-10-27',
		dueDate: '2026-11-09',
		serviceDate: '2026-10-20',
		clientId: 'contact1',
		priceLayout: 'net',
		positions: [{ reference: 'Phone', amount: 50, taxRate: 19, account: 6805 }],
	});
});

test('create booking reads the contact as a plain id as well', () => {
	const body = buildAccountingBody(createAccountingInput(createForm, { clientId: ' contact2 ' }));
	assert.equal(body.clientId, 'contact2');
});

test('create booking with empty Additional Fields sends nothing extra', () => {
	const body = buildAccountingBody(
		createAccountingInput({ ...createForm, paymentStatus: 'unpaid', paidDate: '' }, {}),
	);
	assert.deepEqual(body, {
		type: 'expense',
		date: '2026-10-26',
		paid: false,
		priceLayout: 'net',
		positions: [{ reference: 'Phone', amount: 50, taxRate: 19, account: 6805 }],
	});
});

test('update booking sends every field from Update Fields, with Positions and Clear Fields', () => {
	const body = buildAccountingBody(
		updateAccountingInput(
			{ paymentStatus: '', currencyMode: '' },
			{
				clearFields: ['serviceDate'],
				clientId: 'contact2',
				date: '2026-10-28T00:00:00.000Z',
				documentNumber: 'RE-101',
				dueDate: '2026-11-10T00:00:00.000Z',
				positions: { position: [{ reference: 'Rent', amount: 800, taxRate: 0, account: 0 }] },
				priceLayout: 'gross',
				serviceDate: '2026-10-21T00:00:00.000Z',
				somethingElse: 'ignored',
			},
		),
	);
	assert.deepEqual(body, {
		date: '2026-10-28',
		documentNumber: 'RE-101',
		dueDate: '2026-11-10',
		clientId: 'contact2',
		priceLayout: 'gross',
		positions: [{ reference: 'Rent', amount: 800, taxRate: 0 }],
		serviceDate: null,
	});
});

test('update booking reads the contact as a locator object as well', () => {
	const body = buildAccountingBody(
		updateAccountingInput({}, { clientId: { __rl: true, mode: 'id', value: 'contact3' } }),
	);
	assert.deepEqual(body, { clientId: 'contact3' });
});

test('update booking with empty Update Fields sends nothing', () => {
	assert.deepEqual(buildAccountingBody(updateAccountingInput({ paymentStatus: '', currencyMode: '' }, {})), {});
});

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

test('a reverse-charge rate is sent with the amount as its base, 0 leaves it out', () => {
	const body = buildAccountingBody(
		updateAccountingInput({ paymentStatus: '', currencyMode: '' }, {
			positions: {
				position: [
					{ reference: 'Bauleistung', amount: 1000, taxRate: 0, account: 5925, reverseChargeRate: 19 },
					{ reference: 'Telefon', amount: 50, taxRate: 19, account: 6805, reverseChargeRate: 0 },
				],
			},
		}),
	);
	assert.deepEqual(body.positions, [
		{ reference: 'Bauleistung', amount: 1000, taxRate: 0, account: 5925, reverseChargeRate: 19, reverseChargeBase: 1000 },
		{ reference: 'Telefon', amount: 50, taxRate: 19, account: 6805 },
	]);
});
