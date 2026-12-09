/**
 * Builds the JSON body for create and update.
 * The form only shows one side of each choice (contact or typed client,
 * net or gross, keep or set or clear). This function sends only that side,
 * so the API never sees both.
 */

import {
	collectionFlag,
	collectionList,
	collectionText,
	type CollectionValues,
} from '../../shared/collection';

export interface DocumentBody {
	[key: string]: unknown;
}

interface LineFields {
	lineType?: string;
	title?: string;
	title2?: string;
	quantity?: unknown;
	vatRate?: unknown;
	priceMode?: string;
	netPrice?: unknown;
	grossPrice?: unknown;
	unit?: string;
	style?: string;
	runs?: { run?: TextRunFields[] };
}

interface TextRunFields {
	text?: string;
	bold?: boolean;
	italic?: boolean;
}

interface ClientFields {
	name?: string;
	name2?: string;
	clientNumber?: string;
	address1?: string;
	address2?: string;
	address3?: string;
	countryCode?: string;
	contactPerson?: string;
	email?: string;
	phone?: string;
	taxNumber?: string;
	notes?: string;
}

export interface CreateDocumentInput {
	type: string;
	date?: string;
	number?: string;
	serviceDate?: string;
	serviceDateType?: string;
	serviceDateEnd?: string;
	clientMode?: string;
	clientId?: unknown;
	client?: ClientFields;
	lines: unknown;
	introduction?: string;
	notes?: string;
	priceLayout?: string;
	vatRegulation?: string;
	discountRate?: unknown;
	exportType?: string;
	paidMode?: string;
	paidDate?: string;
	paidNotes?: string;
	finalized?: boolean;
	language?: string;
	dueDate?: string;
	buyerReference?: string;
	orderReference?: string;
}

export interface UpdateDocumentInput {
	date?: string;
	serviceDateMode?: string;
	serviceDate?: string;
	serviceDateType?: string;
	serviceDateEnd?: string;
	clientMode?: string;
	clientId?: unknown;
	client?: ClientFields;
	lines?: unknown;
	introduction?: string;
	notes?: string;
	language?: string;
	priceLayout?: string;
	vatRegulation?: string;
	discountRate?: unknown;
	exportType?: string;
	paidMode?: string;
	paidDate?: string;
	paidNotes?: string;
	sentMode?: string;
	sentDate?: string;
	sentNotes?: string;
	customStatusMode?: string;
	customStatusName?: string;
	customStatusDate?: string;
	customStatusNotes?: string;
	finalized?: boolean;
	dueDate?: string;
	buyerReference?: string;
	orderReference?: string;
	clearFields?: string[];
}

/** Top-level create fields. The service date counts only when its picker is `set`. */
export interface CreateDocumentForm {
	type: string;
	exportType?: string;
	clientMode?: string;
	clientId?: unknown;
	client?: ClientFields;
	lines: unknown;
	serviceDateMode?: string;
	serviceDate?: string;
	serviceDateType?: string;
	serviceDateEnd?: string;
	paidMode?: string;
	paidDate?: string;
	paidNotes?: string;
}

/** Top-level update fields: the pickers and the fields each picker shows. */
export type UpdateDocumentForm = Pick<
	UpdateDocumentInput,
	| 'serviceDateMode'
	| 'serviceDate'
	| 'serviceDateType'
	| 'serviceDateEnd'
	| 'clientMode'
	| 'clientId'
	| 'client'
	| 'paidMode'
	| 'paidDate'
	| 'paidNotes'
	| 'sentMode'
	| 'sentDate'
	| 'sentNotes'
	| 'customStatusMode'
	| 'customStatusName'
	| 'customStatusDate'
	| 'customStatusNotes'
>;

export function createDocumentInput(
	form: CreateDocumentForm,
	additionalFields: CollectionValues,
): CreateDocumentInput {
	const withServiceDate = form.serviceDateMode === 'set';
	return {
		type: form.type,
		exportType: form.exportType,
		clientMode: form.clientMode,
		clientId: form.clientId,
		client: form.client,
		lines: form.lines,
		serviceDate: withServiceDate ? form.serviceDate : undefined,
		serviceDateType: withServiceDate ? form.serviceDateType : undefined,
		serviceDateEnd: withServiceDate ? form.serviceDateEnd : undefined,
		paidMode: form.paidMode,
		paidDate: form.paidDate,
		paidNotes: form.paidNotes,
		...sharedDocumentFields(additionalFields),
		number: collectionText(additionalFields.number),
	};
}

export function updateDocumentInput(
	form: UpdateDocumentForm,
	updateFields: CollectionValues,
): UpdateDocumentInput {
	return {
		serviceDateMode: form.serviceDateMode,
		serviceDate: form.serviceDate,
		serviceDateType: form.serviceDateType,
		serviceDateEnd: form.serviceDateEnd,
		clientMode: form.clientMode,
		clientId: form.clientId,
		client: form.client,
		paidMode: form.paidMode,
		paidDate: form.paidDate,
		paidNotes: form.paidNotes,
		sentMode: form.sentMode,
		sentDate: form.sentDate,
		sentNotes: form.sentNotes,
		customStatusMode: form.customStatusMode,
		customStatusName: form.customStatusName,
		customStatusDate: form.customStatusDate,
		customStatusNotes: form.customStatusNotes,
		...sharedDocumentFields(updateFields),
		exportType: collectionText(updateFields.exportType),
		lines: updateFields.lines,
		clearFields: collectionList(updateFields.clearFields),
	};
}

/** Body of Cancel: the reason only when it has text. */
export function cancelDocumentBody(options: CollectionValues): DocumentBody {
	const reason = collectionText(options.cancellationReason)?.trim();
	return reason ? { cancellationReason: reason } : {};
}

function sharedDocumentFields(fields: CollectionValues) {
	return {
		date: collectionText(fields.date),
		dueDate: collectionText(fields.dueDate),
		introduction: collectionText(fields.introduction),
		notes: collectionText(fields.notes),
		language: collectionText(fields.language),
		priceLayout: collectionText(fields.priceLayout),
		vatRegulation: collectionText(fields.vatRegulation),
		discountRate: fields.discountRate,
		buyerReference: collectionText(fields.buyerReference),
		orderReference: collectionText(fields.orderReference),
		finalized: collectionFlag(fields.finalized),
	};
}

/** What the API reads as "remove". A `null` due date follows the payment term again. */
const CLEARED_VALUES: Record<string, string | number | null> = {
	buyerReference: null,
	discountRate: 0,
	dueDate: null,
	introduction: '',
	notes: '',
	orderReference: null,
};

export function calendarDate(value: unknown): string | undefined {
	if (typeof value !== 'string' || value.length < 10) return undefined;
	const day = value.slice(0, 10);
	return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : undefined;
}

export function locatorId(value: unknown): string | undefined {
	if (typeof value === 'string' && value.trim()) return value.trim();
	if (value && typeof value === 'object' && 'value' in value) {
		const inner = (value as { value?: unknown }).value;
		if (typeof inner === 'string' && inner.trim()) return inner.trim();
	}
	return undefined;
}

export function buildCreateDocumentBody(input: CreateDocumentInput): DocumentBody {
	const body: DocumentBody = {
		type: input.type,
		lines: buildLines(input.lines),
		exportType: input.exportType || 'pdf',
	};

	assignText(body, 'number', input.number);
	assignText(body, 'date', calendarDate(input.date));
	assignText(body, 'introduction', input.introduction);
	assignText(body, 'notes', input.notes);
	assignText(body, 'language', input.language);
	assignText(body, 'priceLayout', input.priceLayout);
	assignText(body, 'vatRegulation', input.vatRegulation);
	assignText(body, 'buyerReference', input.buyerReference);
	assignText(body, 'orderReference', input.orderReference);
	assignDiscount(body, input.discountRate);

	if (input.type === 'invoice') {
		assignServiceDate(body, input.serviceDate, input.serviceDateType, input.serviceDateEnd);
		assignText(body, 'dueDate', calendarDate(input.dueDate));
	}

	if (input.clientMode === 'existing') {
		const clientId = locatorId(input.clientId);
		if (clientId) body.clientId = clientId;
	} else if (input.clientMode === 'inline') {
		const client = buildClient(input.client);
		if (client) body.client = client;
	}

	if (input.paidMode === 'paid') {
		body.paid = true;
		assignText(body, 'paidDate', calendarDate(input.paidDate));
		assignText(body, 'paidNotes', input.paidNotes);
	}

	if (input.finalized) body.finalized = true;
	return body;
}

export function buildUpdateDocumentBody(input: UpdateDocumentInput): DocumentBody {
	const body: DocumentBody = {};

	assignText(body, 'date', calendarDate(input.date));
	assignText(body, 'introduction', input.introduction);
	assignText(body, 'notes', input.notes);
	assignText(body, 'language', input.language);
	assignText(body, 'priceLayout', input.priceLayout);
	assignText(body, 'vatRegulation', input.vatRegulation);
	assignText(body, 'exportType', input.exportType);
	assignText(body, 'buyerReference', input.buyerReference);
	assignText(body, 'orderReference', input.orderReference);
	assignText(body, 'dueDate', calendarDate(input.dueDate));
	assignDiscount(body, input.discountRate);

	if (input.serviceDateMode === 'remove') {
		body.serviceDate = null;
	} else if (input.serviceDateMode === 'set') {
		assignServiceDate(body, input.serviceDate, input.serviceDateType, input.serviceDateEnd);
	}

	if (input.clientMode === 'remove') {
		body.clientId = null;
	} else if (input.clientMode === 'existing') {
		const clientId = locatorId(input.clientId);
		if (clientId) body.clientId = clientId;
	} else if (input.clientMode === 'inline') {
		const client = buildClient(input.client);
		if (client) body.client = client;
	}

	const lines = buildLines(input.lines);
	if (lines.length) body.lines = lines;

	if (input.paidMode === 'paid') {
		body.paid = true;
		assignText(body, 'paidDate', calendarDate(input.paidDate));
		assignText(body, 'paidNotes', input.paidNotes);
	} else if (input.paidMode === 'unpaid') {
		body.paid = false;
	}

	if (input.sentMode === 'sent') {
		body.sent = true;
		assignText(body, 'sentDate', calendarDate(input.sentDate));
		assignText(body, 'sentNotes', input.sentNotes);
	} else if (input.sentMode === 'unsent') {
		body.sent = false;
	}

	if (input.customStatusMode === 'set') {
		body.customStatus = true;
		assignText(body, 'customStatusName', input.customStatusName);
		assignText(body, 'customStatusDate', calendarDate(input.customStatusDate));
		assignText(body, 'customStatusNotes', input.customStatusNotes);
	} else if (input.customStatusMode === 'clear') {
		body.customStatus = false;
	}

	for (const field of input.clearFields ?? []) {
		if (field in CLEARED_VALUES) body[field] = CLEARED_VALUES[field];
	}

	if (input.finalized) body.finalized = true;
	return body;
}

export function buildLines(value: unknown): DocumentBody[] {
	const rows = lineRows(value);
	return rows.map(buildLine);
}

function lineRows(value: unknown): LineFields[] {
	if (!value || typeof value !== 'object') return [];
	const rows = (value as { line?: LineFields[] }).line;
	return Array.isArray(rows) ? rows : [];
}

function buildLine(line: LineFields): DocumentBody {
	if (line.lineType === 'text') return buildTextLine(line);

	const body: DocumentBody = {};
	assignText(body, 'title', line.title);
	assignText(body, 'title2', line.title2);
	assignText(body, 'unit', line.unit);
	const quantity = numberOrUndefined(line.quantity);
	const vatRate = numberOrUndefined(line.vatRate);
	if (quantity !== undefined) body.quantity = quantity;
	if (vatRate !== undefined) body.vatRate = vatRate;

	if (line.priceMode === 'gross') {
		const grossPrice = numberOrUndefined(line.grossPrice);
		if (grossPrice !== undefined) body.grossPrice = grossPrice;
	} else {
		const netPrice = numberOrUndefined(line.netPrice);
		if (netPrice !== undefined) body.netPrice = netPrice;
	}
	return body;
}

function buildTextLine(line: LineFields): DocumentBody {
	const runs = (line.runs?.run ?? [])
		.map((run) => {
			if (!run.text) return undefined;
			const item: DocumentBody = { text: run.text };
			if (run.bold) item.bold = true;
			if (run.italic) item.italic = true;
			return item;
		})
		.filter((run): run is DocumentBody => run !== undefined);

	const body: DocumentBody = {
		type: 'text',
		title: runs.length ? runs.map((run) => run.text).join('') : (line.title ?? ''),
	};
	if (line.style && line.style !== 'n') body.style = line.style;
	if (runs.length) body.runs = runs;
	return body;
}

export function buildClient(client: ClientFields | undefined): DocumentBody | undefined {
	if (!client) return undefined;
	const body: DocumentBody = {};
	for (const key of [
		'name',
		'name2',
		'clientNumber',
		'address1',
		'address2',
		'address3',
		'countryCode',
		'contactPerson',
		'email',
		'phone',
		'taxNumber',
		'notes',
	] as const) {
		assignText(body, key, client[key]);
	}
	return Object.keys(body).length ? body : undefined;
}

function assignServiceDate(
	body: DocumentBody,
	date: string | undefined,
	type: string | undefined,
	end: string | undefined,
): void {
	const serviceDate = calendarDate(date);
	if (!serviceDate) return;
	body.serviceDate = serviceDate;
	body.serviceDateType = type || 'service-date';
	if (body.serviceDateType === 'service-period') {
		assignText(body, 'serviceDateEnd', calendarDate(end));
	}
}

function assignDiscount(body: DocumentBody, value: unknown): void {
	const rate = numberOrUndefined(value);
	if (rate !== undefined && rate !== 0) body.discountRate = rate;
}

function assignText(body: DocumentBody, key: string, value: string | undefined): void {
	if (typeof value === 'string' && value.trim()) body[key] = value.trim();
}

function numberOrUndefined(value: unknown): number | undefined {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
		return Number(value);
	}
	return undefined;
}
