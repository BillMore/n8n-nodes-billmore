import type { IDataObject, IExecuteSingleFunctions, INodeExecutionData } from 'n8n-workflow';

import { pickFields } from './simplify';
import { billmoreApiRequest, billmoreGetAll } from './transport';

/**
 * One page, or every page up to 500 items.
 * Pass simplifyKeys when this list has a Simplify switch.
 */
export async function listBillmore(
	this: IExecuteSingleFunctions,
	path: string,
	query: IDataObject,
	simplifyKeys?: string[],
): Promise<INodeExecutionData[]> {
	const returnAll = this.getNodeParameter('returnAll', false) as boolean;
	let rows: IDataObject[];
	if (returnAll) {
		rows = await billmoreGetAll.call(this, path, query);
	} else {
		const limit = this.getNodeParameter('limit', 50) as number;
		const page = await billmoreApiRequest.call(this, 'GET', path, {
			...query,
			limit,
			skip: 0,
		});
		rows = ((page as { results?: IDataObject[] }).results ?? []) as IDataObject[];
	}
	const simplify = Boolean(simplifyKeys) && (this.getNodeParameter('simplify', false) as boolean);
	return rows.map((json) => ({
		json: simplify && simplifyKeys ? pickFields(json, simplifyKeys) : json,
	}));
}
