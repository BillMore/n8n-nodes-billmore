const test = require('node:test');
const assert = require('node:assert/strict');

const {
	buildProductBody,
	createProductInput,
	updateProductInput,
} = require('../dist/nodes/Billmore/resources/product/body.js');

test('create product sends every field from Additional Fields', () => {
	const body = buildProductBody(
		createProductInput(
			{ title: 'Pen', priceMode: 'net', netPrice: 10, vatRate: 19 },
			{ barcode: '4006381333931', title2: 'Blue ink', notes: 'Note', unit: 'pcs', somethingElse: 'ignored' },
		),
	);
	assert.deepEqual(body, {
		title: 'Pen',
		netPrice: 10,
		vatRate: 19,
		barcode: '4006381333931',
		title2: 'Blue ink',
		notes: 'Note',
		unit: 'pcs',
	});
});

test('create product with empty Additional Fields sends only the title', () => {
	assert.deepEqual(buildProductBody(createProductInput({ title: 'Pen', priceMode: '' }, {})), { title: 'Pen' });
});

test('update product sends every field from Update Fields, with Clear Fields', () => {
	const body = buildProductBody(
		updateProductInput(
			{ priceMode: 'gross', grossPrice: 12 },
			{
				barcode: '4006381333931',
				clearFields: ['unit'],
				title2: 'Blue ink',
				notes: 'Note',
				title: 'Pen XL',
				unit: 'Ignored',
				somethingElse: 'ignored',
			},
		),
	);
	assert.deepEqual(body, {
		title: 'Pen XL',
		title2: 'Blue ink',
		barcode: '4006381333931',
		notes: 'Note',
		unit: '',
		grossPrice: 12,
	});
});

test('update product with empty Update Fields sends nothing', () => {
	assert.deepEqual(buildProductBody(updateProductInput({ priceMode: '' }, {})), {});
});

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
