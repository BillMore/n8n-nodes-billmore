import { NodeApiError, type IDataObject, type IExecuteSingleFunctions, type INodeExecutionData, type JsonObject } from 'n8n-workflow';

import { fileNameFromDisposition } from './content-disposition';
import { describeBillmoreError } from './errors';

/**
 * Downloads a file and puts it on the item as binary data named `data`.
 * The file name comes from Content-Disposition. The type comes from Content-Type.
 */
export async function downloadBillmoreFile(
	context: IExecuteSingleFunctions,
	url: string,
	fallbackName: string,
): Promise<INodeExecutionData[]> {
	const response = (await context.helpers.httpRequestWithAuthentication.call(context, 'billmoreApi', {
		method: 'GET',
		url,
		encoding: 'arraybuffer',
		json: false,
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	})) as { statusCode: number; headers: IDataObject; body: ArrayBuffer | Buffer };

	if (response.statusCode >= 400) {
		throw billmoreStatusError(context, response.statusCode, messageFromBody(response.body));
	}

	const header = (name: string) => {
		const value = response.headers[name] ?? response.headers[name.toLowerCase()];
		if (Array.isArray(value)) return String(value[0]);
		return typeof value === 'string' ? value : undefined;
	};
	const fileName = fileNameFromDisposition(header('content-disposition'), `${fallbackName}.pdf`);
	const mimeType = (header('content-type') ?? '').split(';')[0].trim() || mimeFromName(fileName);
	const buffer = Buffer.isBuffer(response.body) ? response.body : Buffer.from(response.body);
	const binary = await context.helpers.prepareBinaryData(buffer, fileName, mimeType);
	return [{ json: { fileName, mimeType }, binary: { data: binary } }];
}

export function messageFromBody(body: ArrayBuffer | Buffer | string | undefined): string | undefined {
	if (body === undefined) return undefined;
	const text =
		typeof body === 'string'
			? body
			: Buffer.isBuffer(body)
				? body.toString('utf8')
				: Buffer.from(body).toString('utf8');
	try {
		const parsed = JSON.parse(text) as { error?: unknown; message?: unknown };
		if (typeof parsed.error === 'string') return parsed.error;
		if (typeof parsed.message === 'string') return parsed.message;
	} catch {
		return undefined;
	}
	return undefined;
}

export function billmoreStatusError(
	context: IExecuteSingleFunctions,
	statusCode: number,
	apiMessage: string | undefined,
): NodeApiError {
	const described = describeBillmoreError(statusCode, apiMessage);
	return new NodeApiError(context.getNode(), { message: described.message } as JsonObject, {
		message: described.message,
		description: described.description,
		httpCode: String(statusCode),
	});
}

function mimeFromName(fileName: string): string {
	return fileName.toLowerCase().endsWith('.xml') ? 'application/xml' : 'application/pdf';
}
