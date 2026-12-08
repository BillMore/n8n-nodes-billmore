import {
	NodeConnectionTypes,
	type IDataObject,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type IPollFunctions,
} from 'n8n-workflow';

import { LIST_CAP, PAGE_SIZE, TRIGGER_SCAN_CAP } from './shared/constants';
import { billmoreApiRequest, type BillmorePage } from './shared/transport';
import {
	isAfterCursor,
	pickNewItems,
	type Stamped,
	type TriggerCursor,
} from './trigger/filter';

export class BillmoreTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'BillMore Trigger',
		name: 'billmoreTrigger',
		icon: { light: 'file:billmore.svg', dark: 'file:billmore.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"] === "contact" ? "New contact" : "New document"}}',
		description:
			'Starts a workflow when a document or a contact is created. The first check only remembers the newest item. Set Poll Times to every 15 minutes so the API key stays within 5,000 requests per day.',
		defaults: {
			name: 'BillMore Trigger',
		},
		credentials: [{ name: 'billmoreApi', required: true }],
		polling: true,
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		properties: [
			{
				displayName:
					'Set Poll Times to every 15 minutes. Each API key allows 5,000 requests per day, and a check every minute can use that up.',
				name: 'pollHint',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				noDataExpression: true,
				default: 'document',
				options: [
					{
						name: 'New Contact',
						value: 'contact',
						description: 'A contact was created',
					},
					{
						name: 'New Document',
						value: 'document',
						description: 'A document was created',
					},
				],
			},
			{
				displayName: 'Document Type',
				name: 'documentType',
				type: 'options',
				noDataExpression: true,
				default: '',
				displayOptions: { show: { event: ['document'] } },
				description: 'Only documents of this type start the workflow',
				options: [
					{ name: 'Any', value: '' },
					{ name: 'Delivery Note', value: 'delivery-note' },
					{ name: 'Estimate', value: 'estimate' },
					{ name: 'Invoice', value: 'invoice' },
					{ name: 'Order Confirmation', value: 'order-confirmation' },
					{ name: 'Purchase Order', value: 'purchase-order' },
				],
			},
			{
				displayName: 'Max Items',
				name: 'maxItems',
				type: 'number',
				typeOptions: { minValue: 1, maxValue: 100 },
				default: 10,
				description:
					'How many new items to send in one check. The rest are sent on the next check.',
			},
		],
	};

	async poll(this: IPollFunctions): Promise<INodeExecutionData[][] | null> {
		const manual = this.getMode() === 'manual';
		const event = this.getNodeParameter('event', 'document') as string;
		const maxItems = this.getNodeParameter('maxItems', 10) as number;
		const documentType =
			event === 'document' ? (this.getNodeParameter('documentType', '') as string) : '';
		const scope = event === 'contact' ? 'contact' : `document:${documentType}`;

		const staticData = this.getWorkflowStaticData('node');
		const stored = readCursor(staticData);
		const cursor = !manual && stored && staticData.scope === scope ? stored : undefined;

		const items = await loadItems.call(
			this,
			event === 'contact' ? '/contacts' : '/documents',
			event === 'contact' ? {} : { sort: '-createdAt', type: documentType },
			manual ? 'manual' : cursor ? 'follow' : 'baseline',
			cursor,
		);

		const picked = pickNewItems(items, cursor, {
			manual,
			limit: maxItems,
			now: new Date().toISOString(),
		});

		if (!manual && picked.cursor) {
			staticData.scope = scope;
			staticData.lastCreatedAt = picked.cursor.lastCreatedAt;
			staticData.idsAtLastCreatedAt = picked.cursor.idsAtLastCreatedAt;
		}

		if (!picked.emit.length) return null;
		return [picked.emit.map((json) => ({ json: json as IDataObject }))];
	}
}

async function loadItems(
	this: IPollFunctions,
	path: string,
	query: IDataObject,
	mode: 'manual' | 'baseline' | 'follow',
	cursor: TriggerCursor | undefined,
): Promise<Stamped[]> {
	if (mode === 'manual') {
		const page = await billmoreApiRequest.call(this, 'GET', path, { ...query, limit: 1, skip: 0 });
		return ((page as BillmorePage<IDataObject>).results ?? []).filter(hasStamp).map((item) => item as Stamped);
	}

	// The API lists newest first, so a check has to read back to the cursor
	// to reach the oldest new items, which are sent first.
	const cap = mode === 'follow' ? TRIGGER_SCAN_CAP : LIST_CAP;
	const items: Stamped[] = [];
	let skip = 0;
	let newestTime: number | undefined;

	while (items.length < cap) {
		const page = (await billmoreApiRequest.call(this, 'GET', path, {
			...query,
			limit: PAGE_SIZE,
			skip,
		})) as BillmorePage<IDataObject>;
		const batch = page.results ?? [];
		if (!batch.length) break;

		for (const item of batch) {
			if (!hasStamp(item)) continue;
			const stamped = item as Stamped;
			if (mode === 'baseline') {
				const time = Date.parse(stamped.createdAt as string);
				if (newestTime === undefined) newestTime = time;
				if (time < newestTime) return items;
				items.push(stamped);
				continue;
			}
			if (cursor && !isAfterCursor(stamped, cursor)) return items;
			items.push(stamped);
			if (items.length >= cap) return items;
		}

		if (!page.hasMore) break;
		skip += batch.length;
	}

	return items;
}

function hasStamp(item: IDataObject): boolean {
	return typeof item.id === 'string' && typeof item.createdAt === 'string';
}

function readCursor(data: IDataObject): TriggerCursor | undefined {
	if (typeof data.lastCreatedAt !== 'string' || !data.lastCreatedAt) return undefined;
	const ids = Array.isArray(data.idsAtLastCreatedAt)
		? data.idsAtLastCreatedAt.filter((id): id is string => typeof id === 'string')
		: [];
	return { lastCreatedAt: data.lastCreatedAt, idsAtLastCreatedAt: ids };
}
