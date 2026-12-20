import type { IDataObject, IExecuteSingleFunctions, INodeExecutionData } from 'n8n-workflow';

export const documentListKeys = [
	'id',
	'number',
	'type',
	'date',
	'clientName',
	'totalAmount',
	// Present with the option Include Amounts only
	'netAmount',
	'vatAmount',
	'currency',
	'paid',
	'paymentStatus',
	'sent',
	'finalized',
];

export const documentGetKeys = [
	'id',
	'number',
	'type',
	'date',
	'client',
	'lines',
	'totalAmount',
	'currency',
	'exportType',
	'paid',
	'paymentStatus',
];

/** Fields a contact list item actually contains. */
export const contactListKeys = [
	'id',
	'type',
	'name',
	'name2',
	'clientNumber',
	'email',
	'countryCode',
	'defaultExportType',
	'createdAt',
];

export const contactGetKeys = [
	'id',
	'name',
	'type',
	'clientNumber',
	'email',
	'countryCode',
	'phone',
	'taxNumber',
	'vatRegulation',
	'notes',
];

export const accountingKeys = [
	'id',
	'type',
	'date',
	'paid',
	'paidDate',
	'paymentStatus',
	'documentNumber',
	'clientId',
	'priceLayout',
	'positions',
	'receipt',
];

export function pickFields(json: IDataObject, keys: string[]): IDataObject {
	const out: IDataObject = {};
	for (const key of keys) {
		if (json[key] !== undefined) out[key] = json[key];
	}
	return out;
}

/**
 * Simplify switch for a single get. List operations simplify inside their
 * own pager, because a pager replaces the normal request and skips this step.
 */
export async function simplifyItem(
	this: IExecuteSingleFunctions,
	items: INodeExecutionData[],
): Promise<INodeExecutionData[]> {
	if (this.getNodeParameter('operation') === 'getAll') return items;
	if (!this.getNodeParameter('simplify', false)) return items;
	const resource = this.getNodeParameter('resource') as string;
	const keys =
		resource === 'contact'
			? contactGetKeys
			: resource === 'accounting'
				? accountingKeys
				: resource === 'document'
					? documentGetKeys
					: undefined;
	if (!keys) return items;
	return items.map((item) => ({
		json: pickFields(item.json, keys),
		pairedItem: item.pairedItem,
	}));
}
