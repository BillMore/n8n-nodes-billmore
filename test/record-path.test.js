const test = require('node:test');
const assert = require('node:assert/strict');

const { recordPath, recordUrl } = require('../dist/nodes/Billmore/shared/locators.js');
const { Billmore } = require('../dist/nodes/Billmore/Billmore.node.js');

function context(value) {
	return {
		getNodeParameter: (name, fallback, options) => {
			assert.equal(name, 'documentId');
			assert.deepEqual(options, { extractValue: true });
			return value === undefined ? fallback : value;
		},
		getNode: () => ({ name: 'BillMore', type: 'n8n-nodes-billmore.billmore', typeVersion: 1 }),
	};
}

const documentPath = { parameter: 'documentId', base: '/documents', label: 'document' };

test('the ID goes into the path, with the part after it', () => {
	assert.equal(recordPath(context('Ab12Cd34Ef'), documentPath), '/documents/Ab12Cd34Ef');
	assert.equal(
		recordPath(context('Ab12Cd34Ef'), { ...documentPath, suffix: '/send' }),
		'/documents/Ab12Cd34Ef/send',
	);
});

test('the ID is trimmed and encoded', () => {
	assert.equal(recordPath(context('  Ab12  '), documentPath), '/documents/Ab12');
	assert.equal(recordPath(context('a/b?c'), documentPath), '/documents/a%2Fb%3Fc');
});

test('an empty ID stops the node instead of calling the list', () => {
	for (const value of [undefined, '', '   ', '.', '..', null, {}]) {
		assert.throws(() => recordPath(context(value), documentPath), /Choose the document or enter its ID/);
	}
});

test('recordUrl sets the request URL', async () => {
	const options = await recordUrl({ ...documentPath, suffix: '/cancel' }).call(context('Ab12'), {
		method: 'POST',
	});
	assert.equal(options.url, '/documents/Ab12/cancel');
});

test('no routing URL depends on an expression', () => {
	const urls = [];
	const visit = (value) => {
		if (Array.isArray(value)) return value.forEach(visit);
		if (!value || typeof value !== 'object') return;
		if (value.routing?.request?.url !== undefined) urls.push(value.routing.request.url);
		Object.values(value).forEach(visit);
	};
	visit(new Billmore().description.properties);
	assert.ok(urls.length > 0);
	for (const url of urls) assert.doesNotMatch(String(url), /\{\{|toPathSegment/, url);
});
