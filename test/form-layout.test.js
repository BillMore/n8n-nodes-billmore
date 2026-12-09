const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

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
	'document:clientMode',
	'document:dateMode',
	'document:createServiceDateMode',
	'document:serviceDateEnd',
	'document:paidMode',
	'document:paidDate',
	'document:paidNotes',
	'document:serviceDateMode',
	'document:updateServiceDateEnd',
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
