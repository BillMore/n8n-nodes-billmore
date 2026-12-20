const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const { NodeHelpers } = require('n8n-workflow');

const { Billmore } = require('../dist/nodes/Billmore/Billmore.node.js');
const { BillmoreTrigger } = require('../dist/nodes/Billmore/BillmoreTrigger.node.js');
const packageJson = require('../package.json');

const action = new Billmore().description;
const trigger = new BillmoreTrigger().description;

/** Names the n8n review asked to move off the top level of the form. */
const MOVED_INTO_COLLECTIONS = [
	'maxItems',
	'documentType',
	'date',
	'number',
	'introduction',
	'notes',
	'discountRate',
	'language',
	'buyerReference',
	'orderReference',
	'finalized',
	'sendCopy',
	'cancellationReason',
	'contactNotes',
	'productNotes',
	'bookingDocumentNumber',
	'clearFields',
];

const CHECKED_OPERATIONS = ['create', 'update', 'send', 'cancel'];

// Pickers that show or hide other fields, and the optional fields they show.
// A new optional field belongs in Additional Fields, Update Fields, or Options, not on this list.
const TOP_LEVEL_OPTIONAL = [
	'contact:addressMode',
	'contact:updateAddressMode',
	'document:clientMode',
	'document:clientAddressMode',
	'document:updateClientAddressMode',
	'document:dateMode',
	'document:createServiceDateMode',
	'document:paidMode',
	'document:paidDate',
	'document:paidNotes',
	'document:serviceDateMode',
	'document:updateClientMode',
	'document:updatePaidMode',
	'document:updatePaidDate',
	'document:updatePaidNotes',
	'document:sentMode',
	'document:sentDate',
	'document:sentNotes',
	'document:customStatusMode',
	'document:customStatusDate',
	'document:customStatusNotes',
	'product:priceMode',
	'product:updatePriceMode',
	'product:updateChangeVatRate',
	'accounting:bookingPaidDate',
	'accounting:currencyMode',
	'accounting:foreignRate',
	'accounting:foreignRateDate',
	'accounting:updatePaymentStatus',
	'accounting:updateBookingPaidDate',
	'accounting:updateCurrencyMode',
	'accounting:updateForeignRate',
	'accounting:updateForeignRateDate',
];

function walk(properties, visit) {
	for (const property of properties) {
		visit(property);
		for (const option of property.options ?? []) {
			if (option && typeof option === 'object' && 'type' in option) walk([option], visit);
			if (option && Array.isArray(option.values)) walk(option.values, visit);
		}
	}
}

/** `resource:name` for every top-level property shown for create, update, send, or cancel. */
function checkedTopLevel() {
	const checked = [];
	for (const property of action.properties) {
		const show = property.displayOptions?.show ?? {};
		const operations = show.operation ?? [];
		if (!operations.some((operation) => CHECKED_OPERATIONS.includes(operation))) continue;
		for (const resource of show.resource ?? []) checked.push({ key: `${resource}:${property.name}`, property });
	}
	return checked;
}

function isOptional(property) {
	return (
		property.required !== true &&
		!['resourceLocator', 'collection', 'fixedCollection'].includes(property.type)
	);
}

test('no property is a notice', () => {
	for (const description of [action, trigger]) {
		walk(description.properties, (property) => {
			assert.notEqual(property.type, 'notice', `${description.name}: ${property.name}`);
		});
	}
});

test('optional fields named by the review are not on the top level', () => {
	for (const description of [action, trigger]) {
		const names = description.properties.map((property) => property.name);
		for (const name of MOVED_INTO_COLLECTIONS) {
			assert.ok(!names.includes(name), `${description.name} still has ${name} on the top level`);
		}
	}
});

test('the trigger has only the event and its options on the top level', () => {
	assert.deepEqual(
		trigger.properties.map((property) => property.name),
		['event', 'options'],
	);
});

test('top-level fields of create, update, send, and cancel are required, a locator, a collection, or a picker', () => {
	for (const { key, property } of checkedTopLevel()) {
		if (!isOptional(property)) continue;
		assert.ok(
			TOP_LEVEL_OPTIONAL.includes(key),
			`${key} is an optional top-level field. Move it into a collection.`,
		);
	}
});

test('every entry of the picker list is an optional top-level field', () => {
	const optional = checkedTopLevel()
		.filter(({ property }) => isOptional(property))
		.map(({ key }) => key);
	for (const key of TOP_LEVEL_OPTIONAL) {
		assert.ok(optional.includes(key), `${key} is not an optional top-level field. Remove it from the list.`);
	}
});

test('collection options are sorted by display name', () => {
	for (const description of [action, trigger]) {
		walk(description.properties, (property) => {
			if (property.type !== 'collection') return;
			const names = property.options.map((option) => option.displayName);
			const sorted = [...names].sort((a, b) => a.localeCompare(b));
			assert.deepEqual(names, sorted, `${description.name}: ${property.name}`);
		});
	}
});

test('the codex node names are the package name and the node name', () => {
	for (const [description, file] of [
		[action, 'Billmore.node.json'],
		[trigger, 'BillmoreTrigger.node.json'],
	]) {
		const source = JSON.parse(fs.readFileSync(path.join(__dirname, '../nodes/Billmore', file), 'utf8'));
		const built = path.join(__dirname, '../dist/nodes/Billmore', file);
		assert.ok(fs.existsSync(built), `the build did not copy ${file}`);
		assert.deepEqual(JSON.parse(fs.readFileSync(built, 'utf8')), source);
		assert.equal(source.node, `${packageJson.name}.${description.name}`);
	}
});

// The address fields of a collection follow an Address Format picker on the top level of the form.
// n8n decides what to show with this function, so the test asks it instead of reading displayOptions.
const LINE_FIELDS = ['address1', 'address2', 'address3'];
const STRUCTURED_FIELDS = ['addressAddition', 'city', 'street', 'zip'];
const ADDRESS_FIELDS = [...LINE_FIELDS, ...STRUCTURED_FIELDS].sort();

const ADDRESS_FORMS = [
	{ resource: 'contact', operation: 'create', picker: 'addressMode', collection: 'additionalFields' },
	{ resource: 'contact', operation: 'update', picker: 'updateAddressMode', collection: 'updateFields' },
	{
		resource: 'document',
		operation: 'create',
		picker: 'clientAddressMode',
		collection: 'client',
		shownWith: { clientMode: 'inline' },
	},
	{
		resource: 'document',
		operation: 'update',
		picker: 'updateClientAddressMode',
		collection: 'updateClient',
		shownWith: { updateClientMode: 'inline' },
	},
];

function shown(property, values) {
	return NodeHelpers.displayParameter(values, property, { typeVersion: action.version }, action, values);
}

function formProperty(name, values) {
	const matches = action.properties.filter((property) => property.name === name && shown(property, values));
	assert.equal(matches.length, 1, `${values.resource} ${values.operation}: ${name} is shown ${matches.length} times`);
	return matches[0];
}

/** Names of the address fields the collection offers with these form values. */
function offeredAddressFields(form, values) {
	return formProperty(form.collection, values)
		.options.filter((option) => ADDRESS_FIELDS.includes(option.name))
		.filter((option) => NodeHelpers.displayParameter({}, option, { typeVersion: action.version }, action, values))
		.map((option) => option.name)
		.sort();
}

test('each form with an address has its Address Format picker, starting where the form was before', () => {
	for (const form of ADDRESS_FORMS) {
		const values = { resource: form.resource, operation: form.operation, ...form.shownWith };
		const picker = formProperty(form.picker, values);
		const choices = picker.options.map((option) => option.value).sort();
		const isContactUpdate = form.resource === 'contact' && form.operation === 'update';
		assert.deepEqual(choices, isContactUpdate ? ['keep', 'lines', 'structured'] : ['lines', 'structured']);
		assert.equal(picker.default, isContactUpdate ? 'keep' : 'lines');
	}
});

test('the collection offers the address fields of the chosen format only', () => {
	for (const form of ADDRESS_FORMS) {
		const values = { resource: form.resource, operation: form.operation, ...form.shownWith };
		const label = `${form.resource} ${form.operation}`;
		assert.deepEqual(offeredAddressFields(form, { ...values, [form.picker]: 'lines' }), LINE_FIELDS, label);
		assert.deepEqual(
			offeredAddressFields(form, { ...values, [form.picker]: 'structured' }),
			STRUCTURED_FIELDS,
			label,
		);
	}
});

test('Update Contact with Keep Current Address offers no address field', () => {
	const form = ADDRESS_FORMS[1];
	const values = { resource: 'contact', operation: 'update', updateAddressMode: 'keep' };
	assert.deepEqual(offeredAddressFields(form, values), []);
});

test('the client address picker is shown only while the client is typed in', () => {
	for (const [operation, mode, picker] of [
		['create', 'clientMode', 'clientAddressMode'],
		['update', 'updateClientMode', 'updateClientAddressMode'],
	]) {
		const property = action.properties.find((candidate) => candidate.name === picker);
		const values = { resource: 'document', operation };
		assert.equal(shown(property, { ...values, [mode]: 'inline' }), true);
		assert.equal(shown(property, { ...values, [mode]: 'existing' }), false);
	}
});

test('the fields that do not depend on the format are always offered', () => {
	const always = {
		additionalFields: ['buyerReference', 'defaultExportType', 'electronicAddress'],
		updateFields: ['buyerReference', 'defaultExportType', 'electronicAddress'],
		client: ['buyerReference', 'electronicAddress'],
		updateClient: ['buyerReference', 'electronicAddress'],
	};
	for (const form of ADDRESS_FORMS) {
		const values = { resource: form.resource, operation: form.operation, ...form.shownWith };
		const options = formProperty(form.collection, values).options;
		for (const name of always[form.collection]) {
			const option = options.find((candidate) => candidate.name === name);
			assert.ok(option, `${form.collection} has no ${name}`);
			assert.equal(option.displayOptions, undefined, `${form.collection}: ${name} must not depend on a picker`);
		}
	}
});

// The request as the node builds it from the form: checks that each picker is read under its own name.
async function requestBody(resource, operation, parameters) {
	const operations = action.properties.find(
		(property) => property.name === 'operation' && property.displayOptions.show.resource.includes(resource),
	).options;
	const context = {
		getNode: () => ({ name: 'BillMore', type: 'billmore', typeVersion: 1, parameters }),
		getNodeParameter: (name, fallback) => parameters[name] ?? fallback,
	};
	let request = { url: '', body: {} };
	for (const step of operations.find((option) => option.value === operation).routing.send.preSend) {
		request = await step.call(context, request);
	}
	return request.body;
}

const bothAddresses = { address1: 'Musterstraße 1', address2: '10115 Berlin', street: 'Musterstraße 1', zip: '10115', city: 'Berlin' };
const linesOnly = { address1: 'Musterstraße 1', address2: '10115 Berlin' };
const structuredOnly = { addressMode: 'structured', street: 'Musterstraße 1', zip: '10115', city: 'Berlin' };

test('the contact requests follow their Address Format picker', async () => {
	const create = { contactType: 'client', name: 'Muster GmbH', additionalFields: bothAddresses };
	assert.deepEqual(await requestBody('contact', 'create', create), { type: 'client', name: 'Muster GmbH', ...linesOnly });
	assert.deepEqual(await requestBody('contact', 'create', { ...create, addressMode: 'structured' }), {
		type: 'client',
		name: 'Muster GmbH',
		...structuredOnly,
	});

	const update = { contactId: 'abc123', updateFields: { ...bothAddresses, name2: 'Einkauf' } };
	assert.deepEqual(await requestBody('contact', 'update', update), { name2: 'Einkauf' });
	assert.deepEqual(await requestBody('contact', 'update', { ...update, updateAddressMode: 'lines' }), {
		name2: 'Einkauf',
		addressMode: 'lines',
		...linesOnly,
	});
	assert.deepEqual(await requestBody('contact', 'update', { ...update, updateAddressMode: 'structured' }), {
		name2: 'Einkauf',
		...structuredOnly,
	});
	// The picker of Create is not the picker of Update
	assert.deepEqual(await requestBody('contact', 'update', { ...update, addressMode: 'structured' }), {
		name2: 'Einkauf',
	});
});

test('the document requests follow their Client Address Format picker', async () => {
	const line = { line: [{ lineType: 'item', title: 'Work', quantity: 1, vatRate: 19, priceMode: 'net', netPrice: 100 }] };
	const client = { name: 'Mein Kunde', ...bothAddresses };
	const create = { type: 'invoice', lines: line, clientMode: 'inline', client };
	assert.deepEqual((await requestBody('document', 'create', create)).client, { name: 'Mein Kunde', ...linesOnly });
	assert.deepEqual((await requestBody('document', 'create', { ...create, clientAddressMode: 'structured' })).client, {
		name: 'Mein Kunde',
		...structuredOnly,
	});

	const update = { documentId: 'abc123', updateClientMode: 'inline', updateClient: client };
	assert.deepEqual(await requestBody('document', 'update', update), { client: { name: 'Mein Kunde', ...linesOnly } });
	assert.deepEqual(await requestBody('document', 'update', { ...update, updateClientAddressMode: 'structured' }), {
		client: { name: 'Mein Kunde', ...structuredOnly },
	});
	assert.deepEqual(await requestBody('document', 'update', { ...update, clientAddressMode: 'structured' }), {
		client: { name: 'Mein Kunde', ...linesOnly },
	});
});
