const test = require('node:test');
const assert = require('node:assert/strict');

const {
	buildClient,
	buildCreateDocumentBody,
	buildUpdateDocumentBody,
	cancelDocumentBody,
	createDocumentInput,
	documentListQuery,
	updateDocumentInput,
} = require('../dist/nodes/Billmore/resources/document/body.js');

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

const workLine = {
	line: [{ lineType: 'item', title: 'Work', quantity: 1, vatRate: 19, priceMode: 'net', netPrice: 100 }],
};

const createForm = {
	type: 'invoice',
	exportType: 'xrechnung',
	clientMode: 'existing',
	clientId: { mode: 'list', value: 'contact1' },
	client: {},
	lines: workLine,
	dateMode: 'set',
	date: '2026-10-26T00:00:00.000Z',
	serviceDateMode: 'set',
	serviceDate: '2026-10-01T00:00:00.000Z',
	serviceDateType: 'service-period',
	serviceDateEnd: '2026-10-26T00:00:00.000Z',
	paidMode: 'unpaid',
	paidDate: '',
	paidNotes: '',
};

const keepAll = {
	serviceDateMode: 'keep',
	clientMode: 'keep',
	paidMode: 'keep',
	sentMode: 'keep',
	customStatusMode: 'keep',
};

test('create document sends the set date and every field from Additional Fields', () => {
	const body = buildCreateDocumentBody(
		createDocumentInput(createForm, {
			buyerReference: '04011000-12345-34',
			discountRate: 5,
			number: 'RE-2026-0042',
			dueDate: '2026-11-09T00:00:00.000Z',
			finalized: true,
			introduction: 'Hello',
			language: 'en',
			notes: 'Thanks',
			orderReference: 'PO-4711',
			priceLayout: 'gross',
			vatRegulation: 'reverse-charge',
			somethingElse: 'ignored',
		}),
	);
	assert.deepEqual(body, {
		type: 'invoice',
		lines: [{ title: 'Work', quantity: 1, vatRate: 19, netPrice: 100 }],
		exportType: 'xrechnung',
		number: 'RE-2026-0042',
		date: '2026-10-26',
		introduction: 'Hello',
		notes: 'Thanks',
		language: 'en',
		priceLayout: 'gross',
		vatRegulation: 'reverse-charge',
		buyerReference: '04011000-12345-34',
		orderReference: 'PO-4711',
		discountRate: 5,
		serviceDate: '2026-10-01',
		serviceDateType: 'service-period',
		serviceDateEnd: '2026-10-26',
		dueDate: '2026-11-09',
		clientId: 'contact1',
		finalized: true,
	});
});

test('create document with empty Additional Fields sends nothing extra, and no date or service date unless it is set', () => {
	const body = buildCreateDocumentBody(
		createDocumentInput(
			{ ...createForm, clientMode: 'none', dateMode: 'today', serviceDateMode: 'none' },
			{ date: '2026-01-01T00:00:00.000Z' },
		),
	);
	assert.deepEqual(body, {
		type: 'invoice',
		lines: [{ title: 'Work', quantity: 1, vatRate: 19, netPrice: 100 }],
		exportType: 'xrechnung',
	});
});

test('update document sends every field from Update Fields, with Lines and Clear Fields', () => {
	const body = buildUpdateDocumentBody(
		updateDocumentInput(
			{ ...keepAll, sentMode: 'sent', sentDate: '2026-10-27T00:00:00.000Z' },
			{
				buyerReference: '04011000-12345-34',
				clearFields: ['notes'],
				date: '2026-10-26T00:00:00.000Z',
				discountRate: 7,
				dueDate: '2026-11-09T00:00:00.000Z',
				exportType: 'factur-x',
				finalized: true,
				introduction: 'Hello',
				language: 'de',
				lines: { line: [{ lineType: 'text', title: 'Thank you' }] },
				notes: 'Ignored',
				orderReference: 'PO-4711',
				priceLayout: 'net',
				vatRegulation: 'standard',
				somethingElse: 'ignored',
			},
		),
	);
	assert.deepEqual(body, {
		buyerReference: '04011000-12345-34',
		date: '2026-10-26',
		discountRate: 7,
		dueDate: '2026-11-09',
		exportType: 'factur-x',
		finalized: true,
		introduction: 'Hello',
		language: 'de',
		lines: [{ type: 'text', title: 'Thank you' }],
		notes: '',
		orderReference: 'PO-4711',
		priceLayout: 'net',
		vatRegulation: 'standard',
		sent: true,
		sentDate: '2026-10-27',
	});
});

test('update document with empty Update Fields sends nothing', () => {
	assert.deepEqual(buildUpdateDocumentBody(updateDocumentInput(keepAll, {})), {});
});

test('Finalize reads true and the text "true" from an expression, and nothing else', () => {
	const finalized = (value) =>
		buildUpdateDocumentBody(updateDocumentInput(keepAll, { finalized: value })).finalized;
	assert.equal(finalized(true), true);
	assert.equal(finalized('true'), true);
	assert.equal(finalized(' True '), true);
	for (const value of [false, 'false', '', 'yes', 1, null, undefined]) {
		assert.equal(finalized(value), undefined, `finalized for ${JSON.stringify(value)}`);
	}
});

test('cancel sends the reason only when it has text', () => {
	assert.deepEqual(cancelDocumentBody({ cancellationReason: '  Wrong amount  ' }), {
		cancellationReason: 'Wrong amount',
	});
	assert.deepEqual(cancelDocumentBody({ cancellationReason: '   ' }), {});
	assert.deepEqual(cancelDocumentBody({}), {});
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

test('a service period without a readable end stops before the request', async () => {
	const { Billmore } = require('../dist/nodes/Billmore/Billmore.node.js');
	const operations = new Billmore().description.properties.find(
		(property) => property.name === 'operation' && property.displayOptions.show.resource.includes('document'),
	).options;
	const run = async (operation, parameters) => {
		const context = {
			getNode: () => ({ name: 'BillMore', type: 'billmore', typeVersion: 1, parameters }),
			getNodeParameter: (name, fallback) => parameters[name] ?? fallback,
		};
		let request = { url: '', body: {} };
		const steps = operations.find((option) => option.value === operation).routing.send.preSend;
		for (const step of steps) request = await step.call(context, request);
		return request.body;
	};
	const create = {
		type: 'invoice',
		lines: workLine,
		createServiceDateMode: 'set',
		serviceDate: '2026-10-01T00:00:00.000Z',
		serviceDateType: 'service-period',
	};
	const update = {
		documentId: 'abc123',
		serviceDateMode: 'set',
		updateServiceDate: '2026-10-01T00:00:00.000Z',
		updateServiceDateType: 'service-period',
	};
	const missing = /Enter the end of the service period/;

	await assert.rejects(run('create', create), missing);
	await assert.rejects(run('create', { ...create, serviceDateEnd: '31.10.2026' }), missing);
	await assert.rejects(run('update', update), missing);

	const created = await run('create', { ...create, serviceDateEnd: '2026-10-31T00:00:00.000Z' });
	assert.equal(created.serviceDateEnd, '2026-10-31');
	const updated = await run('update', { ...update, updateServiceDateEnd: '2026-10-31T00:00:00.000Z' });
	assert.equal(updated.serviceDateEnd, '2026-10-31');
	const single = await run('create', { ...create, serviceDateType: 'service-date' });
	assert.equal(single.serviceDateEnd, undefined);
});

test('Get Many without filters sends no query', () => {
	assert.deepEqual(documentListQuery({}, {}), {});
});

test('Get Many sends the paid and due date filters as calendar days', () => {
	const query = documentListQuery(
		{
			type: 'invoice',
			paid: 'true',
			paidFrom: '2026-01-01T00:00:00.000Z',
			paidTo: '2026-01-31',
			dueBefore: '2026-02-01T09:30:00',
			clientId: { mode: 'list', value: 'abc123' },
		},
		{},
	);
	assert.deepEqual(query, {
		type: 'invoice',
		paid: 'true',
		paidFrom: '2026-01-01',
		paidTo: '2026-01-31',
		dueBefore: '2026-02-01',
		clientId: 'abc123',
	});
});

test('Get Many leaves out an unset filter and a date that cannot be read', () => {
	const query = documentListQuery({ paid: '', paidFrom: '', dueBefore: '31.01.2026', clientId: { value: '' } }, {});
	assert.deepEqual(query, {});
});

test('Get Many asks for the amounts only with Include Amounts', () => {
	assert.equal(documentListQuery({}, { includeAmounts: true }).include, 'amounts');
	assert.equal(documentListQuery({}, { includeAmounts: 'true' }).include, 'amounts');
	assert.equal(documentListQuery({}, { includeAmounts: false }).include, undefined);
});

const typedClient = {
	name: ' Mein Kunde ',
	name2: 'Einkauf',
	clientNumber: 'K-1',
	address1: 'Musterstraße 1',
	address2: '10115 Berlin',
	address3: 'Hinterhaus',
	street: 'Musterstraße 1',
	zip: '10115',
	city: 'Berlin',
	addressAddition: 'Hinterhaus',
	countryCode: 'DE',
	contactPerson: 'Max Mustermann',
	email: 'info@example.com',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	notes: 'Note',
	buyerReference: '04011000-12345-34',
	electronicAddress: { address: { scheme: '0204', value: '04011000-12345-34' } },
	somethingElse: 'ignored',
};

const typedClientBody = {
	name: 'Mein Kunde',
	name2: 'Einkauf',
	clientNumber: 'K-1',
	countryCode: 'DE',
	contactPerson: 'Max Mustermann',
	email: 'info@example.com',
	phone: '+49 170 123456',
	taxNumber: 'DE123456789',
	notes: 'Note',
	buyerReference: '04011000-12345-34',
	electronicAddress: { scheme: '0204', value: '04011000-12345-34' },
};

const typedClientLines = {
	address1: 'Musterstraße 1',
	address2: '10115 Berlin',
	address3: 'Hinterhaus',
};

const typedClientStructured = {
	addressMode: 'structured',
	street: 'Musterstraße 1',
	zip: '10115',
	city: 'Berlin',
	addressAddition: 'Hinterhaus',
};

test('a typed client with Address Lines sends the lines and no address format', () => {
	assert.deepEqual(buildClient(typedClient, 'lines'), { ...typedClientBody, ...typedClientLines });
});

test('a typed client with Structured sends the format and the structured fields, not the lines', () => {
	assert.deepEqual(buildClient(typedClient, 'structured'), { ...typedClientBody, ...typedClientStructured });
});

// A workflow saved with 1.3.0 has no Client Address Format and only the fields of that version.
test('a typed client from a workflow without the Client Address Format is sent as before', () => {
	const client = {
		name: 'Mein Kunde',
		name2: 'Einkauf',
		clientNumber: 'K-1',
		...typedClientLines,
		countryCode: 'DE',
		contactPerson: 'Max Mustermann',
		email: 'info@example.com',
		phone: '+49 170 123456',
		taxNumber: 'DE123456789',
		notes: 'Note',
	};
	assert.deepEqual(buildClient(client), client);
	assert.deepEqual(buildClient(client, undefined), client);

	const { clientAddressMode, ...form } = { ...createForm, clientMode: 'inline', client };
	assert.equal(clientAddressMode, undefined);
	assert.deepEqual(buildCreateDocumentBody(createDocumentInput(form, {})).client, client);
	assert.deepEqual(
		buildUpdateDocumentBody(updateDocumentInput({ ...keepAll, clientMode: 'inline', client }, {})),
		{ client },
	);
});

test('create and update pass the Client Address Format on to the typed client', () => {
	const created = buildCreateDocumentBody(
		createDocumentInput(
			{ ...createForm, clientMode: 'inline', client: typedClient, clientAddressMode: 'structured' },
			{},
		),
	);
	assert.deepEqual(created.client, { ...typedClientBody, ...typedClientStructured });
	assert.equal(created.clientId, undefined);

	const updated = buildUpdateDocumentBody(
		updateDocumentInput(
			{ ...keepAll, clientMode: 'inline', client: typedClient, clientAddressMode: 'structured' },
			{},
		),
	);
	assert.deepEqual(updated, { client: { ...typedClientBody, ...typedClientStructured } });

	const lines = buildUpdateDocumentBody(
		updateDocumentInput({ ...keepAll, clientMode: 'inline', client: typedClient, clientAddressMode: 'lines' }, {}),
	);
	assert.deepEqual(lines, { client: { ...typedClientBody, ...typedClientLines } });
});

test('the Client Address Format counts only for a typed client', () => {
	const existing = buildCreateDocumentBody(
		createDocumentInput({ ...createForm, client: typedClient, clientAddressMode: 'structured' }, {}),
	);
	assert.equal(existing.clientId, 'contact1');
	assert.equal(existing.client, undefined);

	const kept = buildUpdateDocumentBody(
		updateDocumentInput({ ...keepAll, client: typedClient, clientAddressMode: 'structured' }, {}),
	);
	assert.deepEqual(kept, {});
});

test('a typed client without any field is not sent, also with Structured', () => {
	assert.equal(buildClient({}, 'structured'), undefined);
	assert.equal(buildClient({ street: ' ' }, 'structured'), undefined);
	assert.equal(buildClient(undefined, 'structured'), undefined);
});
