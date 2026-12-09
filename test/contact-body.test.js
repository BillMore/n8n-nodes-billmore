const test = require('node:test');
const assert = require('node:assert/strict');

const {
	buildContactBody,
	createContactInput,
	updateContactInput,
} = require('../dist/nodes/Billmore/resources/contact/body.js');

const allContactFields = {
	address1: 'Musterstraße 1',
	address2: '10115 Berlin',
	address3: 'Hinterhaus',
	clientNumber: '10042',
	contactPerson: 'Max Mustermann',
	countryCode: 'AT',
	creditorNumber: '70001',
	customFields: { field: [{ key: 'color', value: 'blue' }] },
	debtorNumber: '10001',
	email: 'info@example.com',
	iban: 'DE02120300000000202051',
	name2: 'Einkauf',
	notes: 'Note',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	vatRegulation: 'reverse-charge',
	somethingElse: 'ignored',
};

const allContactBody = {
	address1: 'Musterstraße 1',
	address2: '10115 Berlin',
	address3: 'Hinterhaus',
	clientNumber: '10042',
	contactPerson: 'Max Mustermann',
	countryCode: 'AT',
	creditorNumber: '70001',
	customFields: { color: 'blue' },
	debtorNumber: '10001',
	email: 'info@example.com',
	iban: 'DE02120300000000202051',
	name2: 'Einkauf',
	notes: 'Note',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	vatRegulation: 'reverse-charge',
};

test('create contact sends every field from Additional Fields', () => {
	const body = buildContactBody(
		createContactInput({ type: 'supplier', name: ' Muster GmbH ' }, allContactFields),
	);
	assert.deepEqual(body, { type: 'supplier', name: 'Muster GmbH', ...allContactBody });
});

test('create contact with empty Additional Fields sends only the type and the name', () => {
	const body = buildContactBody(createContactInput({ type: 'client', name: 'Muster GmbH' }, {}));
	assert.deepEqual(body, { type: 'client', name: 'Muster GmbH' });
});

test('update contact sends every field from Update Fields, with Clear Fields', () => {
	const body = buildContactBody(
		updateContactInput({
			...allContactFields,
			name: 'Muster AG',
			type: 'other',
			clearFields: ['email'],
		}),
	);
	assert.deepEqual(body, { ...allContactBody, name: 'Muster AG', type: 'other', email: '' });
});

test('update contact with empty Update Fields sends nothing', () => {
	assert.deepEqual(buildContactBody(updateContactInput({})), {});
});

test('contact update sends only the filled fields', () => {
	const body = buildContactBody({ name: ' Muster GmbH ', email: '', notes: 'Note' });
	assert.deepEqual(body, { name: 'Muster GmbH', notes: 'Note' });
});

test('contact update clears the chosen fields and ignores their values', () => {
	const body = buildContactBody({
		name: 'Muster GmbH',
		notes: 'Ignored',
		email: 'ignored@example.com',
		customFields: { field: [{ key: 'color', value: 'blue' }] },
		clearFields: ['notes', 'email', 'customFields', 'name', 'type'],
	});
	assert.deepEqual(body, {
		name: 'Muster GmbH',
		notes: '',
		email: '',
		customFields: {},
	});
});
