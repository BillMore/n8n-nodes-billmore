const test = require('node:test');
const assert = require('node:assert/strict');

const { buildContactBody } = require('../dist/nodes/Billmore/resources/contact/body.js');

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
