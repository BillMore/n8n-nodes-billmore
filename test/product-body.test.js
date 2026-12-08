const test = require('node:test');
const assert = require('node:assert/strict');

const { buildProductBody } = require('../dist/nodes/Billmore/resources/product/body.js');

test('product net price is sent without the gross price', () => {
	const body = buildProductBody({
		title: ' Pen ',
		priceMode: 'net',
		netPrice: 10,
		grossPrice: 12,
		vatRate: 19,
	});
	assert.equal(body.title, 'Pen');
	assert.equal(body.netPrice, 10);
	assert.equal(body.grossPrice, undefined);
	assert.equal(body.vatRate, 19);
});

test('product gross price is sent without the net price', () => {
	const body = buildProductBody({
		title: 'Pen',
		priceMode: 'gross',
		netPrice: 10,
		grossPrice: 12,
		vatRate: 0,
	});
	assert.equal(body.grossPrice, 12);
	assert.equal(body.netPrice, undefined);
	assert.equal(body.vatRate, 0);
});

test('product update clears the chosen text fields and ignores their values', () => {
	const body = buildProductBody({
		title2: 'Ignored',
		notes: 'Ignored',
		clearFields: ['title2', 'unit', 'barcode', 'notes', 'title'],
	});
	assert.deepEqual(body, { title2: '', unit: '', barcode: '', notes: '' });
});

test('product with no price mode sends no price', () => {
	const body = buildProductBody({
		title: 'Pen',
		priceMode: '',
		netPrice: 10,
		grossPrice: 12,
		vatRate: 19,
	});
	assert.deepEqual(body, { title: 'Pen' });
});
