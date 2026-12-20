const test = require('node:test');
const assert = require('node:assert/strict');

const {
	IDEMPOTENCY_HEADER,
	idempotencyHeaders,
	withIdempotencyKey,
} = require('../dist/nodes/Billmore/shared/idempotency.js');
const { Billmore } = require('../dist/nodes/Billmore/Billmore.node.js');
const { paymentOperations } = require('../dist/nodes/Billmore/resources/payment/index.js');
const { buildContactBody, createContactInput } = require('../dist/nodes/Billmore/resources/contact/body.js');
const { buildProductBody, createProductInput } = require('../dist/nodes/Billmore/resources/product/body.js');
const { buildAccountingBody, createAccountingInput } = require('../dist/nodes/Billmore/resources/accounting/body.js');
const { buildCreateDocumentBody, createDocumentInput } = require('../dist/nodes/Billmore/resources/document/body.js');

test('the key becomes the Idempotency-Key header, an empty field sends none', () => {
	assert.equal(IDEMPOTENCY_HEADER, 'Idempotency-Key');
	assert.deepEqual(idempotencyHeaders('order-4711'), { 'Idempotency-Key': 'order-4711' });
	assert.deepEqual(idempotencyHeaders('  order-4711  '), { 'Idempotency-Key': 'order-4711' });
	assert.deepEqual(idempotencyHeaders(4711), { 'Idempotency-Key': '4711' }, 'an expression that returns a number');
	for (const value of [undefined, null, '', '   ', NaN, {}, [], true]) {
		assert.equal(idempotencyHeaders(value), undefined, String(value));
	}
});

test('the header is added next to the headers a request already has', () => {
	const plain = { url: '/contacts', body: { name: 'A' } };
	assert.equal(withIdempotencyKey(plain, ''), plain);
	assert.equal('headers' in plain, false, 'without a key the request is sent as before');

	const request = withIdempotencyKey({ url: '/contacts', headers: { Accept: 'application/json' } }, 'k1');
	assert.deepEqual(request.headers, { Accept: 'application/json', 'Idempotency-Key': 'k1' });
	assert.deepEqual(withIdempotencyKey({ url: '/contacts' }, 'k1').headers, { 'Idempotency-Key': 'k1' });
});

test('the key is never part of a request body', () => {
	const additional = { idempotencyKey: 'order-4711' };
	const bodies = [
		buildContactBody(createContactInput({ type: 'client', name: 'A' }, additional)),
		buildProductBody(createProductInput({ title: 'Pen', priceMode: '' }, additional)),
		buildAccountingBody(
			createAccountingInput(
				{
					type: 'expense',
					date: '2026-12-15',
					paymentStatus: 'unpaid',
					priceLayout: 'gross',
					positions: { position: [{ reference: 'R', amount: 10, taxRate: 19 }] },
					currencyMode: '',
				},
				additional,
			),
		),
		buildCreateDocumentBody(
			createDocumentInput(
				{
					type: 'invoice',
					exportType: 'pdf',
					clientMode: 'none',
					lines: { line: [{ title: 'Work', quantity: 1, netPrice: 10, vatRate: 19 }] },
					dateMode: 'today',
					serviceDateMode: 'none',
					paidMode: 'unpaid',
				},
				additional,
			),
		),
	];
	for (const body of bodies) {
		assert.equal(JSON.stringify(body).includes('order-4711'), false, JSON.stringify(body));
		assert.equal('idempotencyKey' in body, false);
	}
});

test('Idempotency Key is the same option on every Create and on the payment writes, and nowhere else', () => {
	const properties = new Billmore().description.properties;
	const optionsOf = (property) => property.options ?? [];
	const keyOf = (property) => optionsOf(property).find((option) => option.name === 'idempotencyKey');
	for (const resource of ['document', 'contact', 'product', 'accounting']) {
		const create = properties.find(
			(property) =>
				property.name === 'additionalFields' &&
				property.displayOptions?.show?.resource?.includes(resource) &&
				property.displayOptions?.show?.operation?.includes('create'),
		);
		assert.ok(create, `Additional Fields of ${resource} create`);
		assert.equal(keyOf(create)?.displayName, 'Idempotency Key', `${resource} create has the option`);
	}
	const payment = properties.find((property) => property.name === 'paymentOptions');
	assert.deepEqual(payment.displayOptions.show.operation, ['add', 'settle', 'reverse', 'correct']);
	assert.equal(keyOf(payment)?.displayName, 'Idempotency Key');
	assert.deepEqual(optionsOf(payment).map((option) => option.name), ['idempotencyKey', 'note']);

	const elsewhere = properties.filter(
		(property) => !['additionalFields', 'paymentOptions'].includes(property.name) && (property.name === 'idempotencyKey' || keyOf(property)),
	);
	assert.deepEqual(elsewhere.map((property) => property.name), []);
});

test('the payment form has no Expected Version and no Operation ID', () => {
	const properties = new Billmore().description.properties;
	const names = properties.flatMap((property) => [property.name, ...(property.options ?? []).map((option) => option.name)]);
	assert.equal(names.includes('expectedVersion'), false);
	assert.equal(names.includes('operationId'), false);
});

test('a payment write sends the key as the header and nothing of it in the body; Get sends none', async () => {
	const run = (operation, parameters) => {
		const preSend = paymentOperations.options.find((option) => option.value === operation).routing.send.preSend[0];
		const context = {
			getNodeParameter: (name, fallback) => (name in parameters ? parameters[name] : fallback),
			getNode: () => ({ name: 'BillMore' }),
		};
		return preSend.call(context, { url: '' });
	};
	const base = { paymentRecordType: 'invoice', paymentInvoiceId: 'doc1', paymentDate: '2026-12-15' };

	const add = await run('add', { ...base, paymentAmount: 595, paymentMethod: 'transfer', paymentOptions: { idempotencyKey: ' bank-tx-4711 ', note: 'Rate 1' } });
	assert.equal(add.url, '/documents/doc1/payments');
	assert.deepEqual(add.headers, { 'Idempotency-Key': 'bank-tx-4711' });
	assert.deepEqual(add.body, { date: '2026-12-15', action: 'add', amountMinor: 59500, method: 'transfer', note: 'Rate 1' });

	for (const operation of ['settle', 'reverse', 'correct']) {
		const request = await run(operation, { ...base, paymentId: 'p1', paymentAmount: 5, paymentMethod: 'cash', settleMethod: '', paymentOptions: { idempotencyKey: 'k1' } });
		assert.deepEqual(request.headers, { 'Idempotency-Key': 'k1' }, operation);
		assert.equal(JSON.stringify(request.body).includes('k1'), false, operation);
	}

	// No key, or one left over from another operation on Get: the request is sent as before
	assert.equal('headers' in (await run('settle', { ...base, settleMethod: '', paymentOptions: {} })), false);
	assert.equal('headers' in (await run('settle', { ...base, settleMethod: '', paymentOptions: { operationId: '1b4e28ba-2fa1-41d2-883f-0016d3cca427' } })), false);
	const get = await run('get', { ...base, paymentOptions: { idempotencyKey: 'k1' } });
	assert.deepEqual(get, { url: '/documents/doc1/payments' });
});
