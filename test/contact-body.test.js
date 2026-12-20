const test = require('node:test');
const assert = require('node:assert/strict');

const {
	buildContactBody,
	createContactInput,
	updateContactInput,
} = require('../dist/nodes/Billmore/resources/contact/body.js');

// What Additional Fields and Update Fields can hold, by part of the form.
const lineFields = {
	address1: 'Musterstraße 1',
	address2: '10115 Berlin',
	address3: 'Hinterhaus',
};

const structuredFields = {
	street: 'Musterstraße 1',
	zip: '10115',
	city: 'Berlin',
	addressAddition: 'Hinterhaus',
};

const otherFields = {
	buyerReference: '04011000-12345-34',
	clientNumber: '10042',
	contactPerson: 'Max Mustermann',
	countryCode: 'AT',
	creditorNumber: '70001',
	customFields: { field: [{ key: 'color', value: 'blue' }] },
	debtorNumber: '10001',
	defaultExportType: 'xrechnung',
	electronicAddress: { address: { scheme: '0204', value: ' 04011000-12345-34 ' } },
	email: 'info@example.com',
	iban: 'DE02120300000000202051',
	name2: 'Einkauf',
	notes: 'Note',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	vatRegulation: 'reverse-charge',
	somethingElse: 'ignored',
};

const otherBody = {
	buyerReference: '04011000-12345-34',
	clientNumber: '10042',
	contactPerson: 'Max Mustermann',
	countryCode: 'AT',
	creditorNumber: '70001',
	customFields: { color: 'blue' },
	debtorNumber: '10001',
	defaultExportType: 'xrechnung',
	electronicAddress: { scheme: '0204', value: '04011000-12345-34' },
	email: 'info@example.com',
	iban: 'DE02120300000000202051',
	name2: 'Einkauf',
	notes: 'Note',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	vatRegulation: 'reverse-charge',
};

// A saved workflow can hold the fields of both formats; only one side is sent.
const everyField = { ...lineFields, ...structuredFields, ...otherFields };

const created = { type: 'supplier', name: 'Muster GmbH' };

test('create contact with Address Lines sends the lines and every other field, and no address format', () => {
	const body = buildContactBody(
		createContactInput({ type: 'supplier', name: ' Muster GmbH ', addressMode: 'lines' }, everyField),
	);
	assert.deepEqual(body, { ...created, ...lineFields, ...otherBody });
});

test('create contact with Structured sends the format and the structured fields, not the lines', () => {
	const body = buildContactBody(createContactInput({ ...created, addressMode: 'structured' }, everyField));
	assert.deepEqual(body, { ...created, addressMode: 'structured', ...structuredFields, ...otherBody });
});

test('create contact with Structured and no address field still sends the format', () => {
	const body = buildContactBody(createContactInput({ ...created, addressMode: 'structured' }, {}));
	assert.deepEqual(body, { ...created, addressMode: 'structured' });
});

test('create contact with empty Additional Fields sends only the type and the name', () => {
	const body = buildContactBody(createContactInput({ type: 'client', name: 'Muster GmbH', addressMode: 'lines' }, {}));
	assert.deepEqual(body, { type: 'client', name: 'Muster GmbH' });
});

// A workflow saved with 1.3.0 has no Address Format and only the fields of that version.
test('create contact from a workflow without the Address Format sends what it sent before', () => {
	const fields = {
		...lineFields,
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
	};
	const body = buildContactBody(createContactInput(created, fields));
	assert.deepEqual(body, { ...created, ...fields, customFields: { color: 'blue' } });
});

test('update contact with Keep Current Address sends every other field and nothing of the address', () => {
	for (const form of [{ addressMode: 'keep' }, {}, undefined, { addressMode: 'something else' }]) {
		const body = buildContactBody(
			updateContactInput({ ...everyField, name: 'Muster AG', type: 'other', clearFields: ['email'] }, form),
		);
		assert.deepEqual(body, { ...otherBody, name: 'Muster AG', type: 'other', email: '' });
	}
});

test('update contact with Address Lines sends the format and the lines, not the structured fields', () => {
	const body = buildContactBody(updateContactInput(everyField, { addressMode: 'lines' }));
	assert.deepEqual(body, { addressMode: 'lines', ...lineFields, ...otherBody });
});

test('update contact with Structured sends the format and the structured fields, not the lines', () => {
	const body = buildContactBody(updateContactInput(everyField, { addressMode: 'structured' }));
	assert.deepEqual(body, { addressMode: 'structured', ...structuredFields, ...otherBody });
});

test('update contact with a format and no address field sends the format alone', () => {
	assert.deepEqual(buildContactBody(updateContactInput({}, { addressMode: 'lines' })), { addressMode: 'lines' });
	assert.deepEqual(buildContactBody(updateContactInput({}, { addressMode: 'structured' })), {
		addressMode: 'structured',
	});
});

test('update contact with empty Update Fields sends nothing', () => {
	assert.deepEqual(buildContactBody(updateContactInput({})), {});
	assert.deepEqual(buildContactBody(updateContactInput({}, { addressMode: 'keep' })), {});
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

test('Clear Fields empties address fields whatever the Address Format is', () => {
	const clearFields = ['address1', 'address2', 'address3', 'street', 'zip', 'city', 'addressAddition'];
	const cleared = {
		address1: '',
		address2: '',
		address3: '',
		street: '',
		zip: '',
		city: '',
		addressAddition: '',
	};
	assert.deepEqual(buildContactBody(updateContactInput({ clearFields }, { addressMode: 'keep' })), cleared);
	assert.deepEqual(buildContactBody(updateContactInput({ clearFields }, { addressMode: 'structured' })), {
		addressMode: 'structured',
		...cleared,
	});
});

test('Clear Fields removes the buyer reference with an empty text, the export type and the electronic address with null', () => {
	const body = buildContactBody(
		updateContactInput({
			...otherFields,
			clearFields: ['buyerReference', 'defaultExportType', 'electronicAddress'],
		}),
	);
	assert.equal(body.buyerReference, '');
	assert.equal(body.defaultExportType, null);
	assert.equal(body.electronicAddress, null);
});

test('the electronic address is sent only with a value, and counts as email without a scheme', () => {
	const bodyOf = (electronicAddress) => buildContactBody(createContactInput(created, { electronicAddress }));
	assert.deepEqual(bodyOf({ address: { scheme: 'EM', value: ' rechnung@example.com ' } }).electronicAddress, {
		scheme: 'EM',
		value: 'rechnung@example.com',
	});
	assert.deepEqual(bodyOf({ address: { value: 'rechnung@example.com' } }).electronicAddress, {
		scheme: 'EM',
		value: 'rechnung@example.com',
	});
	for (const empty of [undefined, {}, { address: {} }, { address: { scheme: '0204', value: '  ' } }, 'text']) {
		assert.equal('electronicAddress' in bodyOf(empty), false);
	}
});
