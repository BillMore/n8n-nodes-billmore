const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCreateDocumentBody, buildUpdateDocumentBody } = require('../dist/nodes/Billmore/resources/document/body.js');

test('create document sends an existing contact id and not the typed client', () => {
	const body = buildCreateDocumentBody({
		type: 'invoice',
		clientMode: 'existing',
		clientId: { mode: 'list', value: 'abc123' },
		client: { name: 'Not sent' },
		lines: { line: [] },
		exportType: 'pdf',
	});
	assert.equal(body.clientId, 'abc123');
	assert.equal(body.client, undefined);
});

test('create document sends a typed client and not the contact id', () => {
	const body = buildCreateDocumentBody({
		type: 'estimate',
		clientMode: 'inline',
		clientId: { value: 'abc123' },
		client: { name: ' Mein Kunde ', countryCode: 'DE' },
		lines: { line: [] },
		exportType: '',
	});
	assert.equal(body.clientId, undefined);
	assert.deepEqual(body.client, { name: 'Mein Kunde', countryCode: 'DE' });
	assert.equal(body.exportType, 'pdf');
});

test('create document sends a net price and not the gross price on a line', () => {
	const body = buildCreateDocumentBody({
		type: 'invoice',
		lines: {
			line: [
				{
					lineType: 'item',
					title: 'Work',
					quantity: 1,
					vatRate: 19,
					priceMode: 'net',
					netPrice: 100,
					grossPrice: 119,
				},
			],
		},
		exportType: 'pdf',
	});
	assert.equal(body.lines[0].netPrice, 100);
	assert.equal(body.lines[0].grossPrice, undefined);
});

test('create document keeps the space between text runs', () => {
	const body = buildCreateDocumentBody({
		type: 'invoice',
		lines: {
			line: [
				{
					lineType: 'text',
					title: 'unused',
					runs: { run: [{ text: 'Hello ' }, { text: 'there', bold: true }] },
				},
			],
		},
		exportType: 'pdf',
	});
	assert.equal(body.lines[0].type, 'text');
	assert.equal(body.lines[0].title, 'Hello there');
	assert.equal(body.lines[0].runs[0].text, 'Hello ');
	assert.equal(body.lines[0].runs[1].bold, true);
});

test('create invoice sends the service period, an estimate does not', () => {
	const invoice = buildCreateDocumentBody({
		type: 'invoice',
		serviceDate: '2026-10-01T00:00:00.000Z',
		serviceDateType: 'service-period',
		serviceDateEnd: '2026-10-26',
		dueDate: '2026-11-01T12:00:00.000Z',
		paidMode: 'paid',
		paidDate: '2026-10-26T00:00:00.000Z',
		lines: { line: [] },
		exportType: 'factur-x',
	});
	assert.equal(invoice.serviceDate, '2026-10-01');
	assert.equal(invoice.serviceDateType, 'service-period');
	assert.equal(invoice.serviceDateEnd, '2026-10-26');
	assert.equal(invoice.dueDate, '2026-11-01');
	assert.equal(invoice.paid, true);
	assert.equal(invoice.paidDate, '2026-10-26');

	const estimate = buildCreateDocumentBody({
		type: 'estimate',
		serviceDate: '2026-10-01T00:00:00.000Z',
		dueDate: '2026-11-01',
		lines: { line: [] },
		exportType: 'pdf',
	});
	assert.equal(estimate.serviceDate, undefined);
	assert.equal(estimate.dueDate, undefined);
});

test('update document clears service date, contact, paid, and custom status', () => {
	const body = buildUpdateDocumentBody({
		serviceDateMode: 'remove',
		clientMode: 'remove',
		paidMode: 'unpaid',
		customStatusMode: 'clear',
	});
	assert.deepEqual(body, {
		serviceDate: null,
		clientId: null,
		paid: false,
		customStatus: false,
	});
});

test('update document clears the chosen fields and ignores their values', () => {
	const body = buildUpdateDocumentBody({
		introduction: 'Ignored',
		discountRate: 10,
		clearFields: ['introduction', 'notes', 'discountRate', 'dueDate', 'buyerReference', 'orderReference', 'date'],
	});
	assert.deepEqual(body, {
		introduction: '',
		notes: '',
		discountRate: 0,
		dueDate: null,
		buyerReference: null,
		orderReference: null,
	});
});

test('update document leaves a kept field out of the body', () => {
	const body = buildUpdateDocumentBody({
		serviceDateMode: 'keep',
		clientMode: 'keep',
		paidMode: 'keep',
		sentMode: 'keep',
		customStatusMode: 'keep',
		discountRate: 0,
	});
	assert.deepEqual(body, {});
});
