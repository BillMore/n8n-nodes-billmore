const test = require('node:test');
const assert = require('node:assert/strict');

const { fileNameFromDisposition } = require('../dist/nodes/Billmore/shared/content-disposition.js');

test('a missing header uses the fallback file name', () => {
	assert.equal(fileNameFromDisposition(undefined, 'document.pdf'), 'document.pdf');
	assert.equal(fileNameFromDisposition('', 'document.pdf'), 'document.pdf');
});

test('the plain file name is read from the header', () => {
	assert.equal(
		fileNameFromDisposition('attachment; filename="invoice.pdf"', 'document.pdf'),
		'invoice.pdf',
	);
	assert.equal(fileNameFromDisposition('attachment; filename=invoice.pdf', 'document.pdf'), 'invoice.pdf');
});

test('the UTF-8 file name wins and percent encoding is decoded', () => {
	const header = "attachment; filename=\"invoice.pdf\"; filename*=UTF-8''Rechnung%20Mai.pdf";
	assert.equal(fileNameFromDisposition(header, 'document.pdf'), 'Rechnung Mai.pdf');
});

test('a broken encoded name is kept as written', () => {
	assert.equal(fileNameFromDisposition("attachment; filename*=UTF-8''100%file.pdf", 'document.pdf'), '100%file.pdf');
});

test('folder parts and control characters are removed from the name', () => {
	assert.equal(
		fileNameFromDisposition("attachment; filename*=UTF-8''..%2F..%2Fetc%2Finvoice.pdf", 'document.pdf'),
		'invoice.pdf',
	);
	assert.equal(fileNameFromDisposition('attachment; filename="C:\\temp\\invoice.pdf"', 'document.pdf'), 'invoice.pdf');
	assert.equal(fileNameFromDisposition("attachment; filename*=UTF-8''in%00voice.pdf", 'document.pdf'), 'invoice.pdf');
});

test('a name that is only dots uses the fallback', () => {
	assert.equal(fileNameFromDisposition('attachment; filename=".."', 'document.pdf'), 'document.pdf');
});
