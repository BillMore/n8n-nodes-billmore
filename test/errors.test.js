const test = require('node:test');
const assert = require('node:assert/strict');

const { describeBillmoreError } = require('../dist/nodes/Billmore/shared/errors.js');

const SUPPORT = 'Ask support@billmore.de to enable email sending on this API key.';

test('a missing read or write permission points to creating a key, not to support', () => {
	const message =
		"This API key is not permitted to change contacts. It needs the 'contacts:write' permission. The permissions of a key are chosen when it is created: create a key with this permission in BillMore under Extensions > API.";
	const described = describeBillmoreError(403, message);
	assert.equal(described.message, message);
	assert.match(described.description, /create a key with it in BillMore under Extensions, then API/);
	assert.ok(!described.description.includes('support@billmore.de'));
});

test('a missing email:send permission points to support', () => {
	const described = describeBillmoreError(
		403,
		"This API key is not permitted to send emails. Please contact support@billmore.de to request the 'email:send' permission.",
	);
	assert.equal(described.description, SUPPORT);
});

test('other refusals that mention email keep their hint', () => {
	assert.equal(describeBillmoreError(403, 'Email sending is not enabled for this company').description, SUPPORT);
});

test('any other 403 points to the subscription', () => {
	for (const message of ['Subscription expired', 'Document limit reached', undefined]) {
		assert.match(describeBillmoreError(403, message).description, /^The subscription is expired/);
	}
});

test('the two request limits keep their own hints', () => {
	assert.match(describeBillmoreError(429, 'Limit Exceeded').description, /after 00:00 UTC/);
	assert.match(describeBillmoreError(429, 'Too Many Requests').description, /^This key reached its request limit/);
});
