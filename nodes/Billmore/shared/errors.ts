export interface BillmoreErrorText {
	message: string;
	description: string;
}

/**
 * The API body is `{ error: "..." }`. A rejected key returns `{ message }`
 * instead. The message is that text. The description tells the
 * user what to do next.
 */
export function describeBillmoreError(
	statusCode: number | undefined,
	apiMessage: string | undefined,
): BillmoreErrorText {
	const message = apiMessage?.trim() || fallbackMessage(statusCode);
	return { message, description: howToFix(statusCode, message) };
}

function fallbackMessage(statusCode: number | undefined): string {
	switch (statusCode) {
		case 401:
			return 'The API key was rejected';
		case 403:
			return 'BillMore refused this request';
		case 409:
			return 'The file is not ready';
		case 413:
			return 'The file is larger than 4 MB';
		case 415:
			return 'The file type is not allowed';
		case 422:
			return 'The invoice data is not valid';
		case 429:
			return 'The API key reached its request limit';
		default:
			return 'BillMore could not complete the request';
	}
}

function howToFix(statusCode: number | undefined, message: string): string {
	const lower = message.toLowerCase();
	switch (statusCode) {
		case 401:
			return 'Create a new key in BillMore under Extensions, then API, and paste it into this credential.';
		case 403:
			// The API names the missing permission in quotes. Only email:send is granted by support.
			if (lower.includes("'email:send'")) {
				return 'Ask support@billmore.de to enable email sending on this API key.';
			}
			if (lower.includes('permission')) {
				return 'This API key lacks the permission named above. Permissions are chosen when a key is created: create a key with it in BillMore under Extensions, then API, and paste it into this credential.';
			}
			if (lower.includes('email')) {
				return 'Ask support@billmore.de to enable email sending on this API key.';
			}
			return 'The subscription is expired or this action is not included in the plan. Check the subscription in BillMore.';
		case 409:
			if (lower.includes('already exists')) {
				return 'Choose another document number, or leave the number empty and BillMore will assign one.';
			}
			if (lower.includes('clientnumber') || lower.includes('client number')) {
				return 'Choose another client number. This one is already used by a contact.';
			}
			if (lower.includes('finalized')) {
				return 'A finalized booking cannot be deleted. Change it in BillMore if you still need to.';
			}
			if (lower.includes('receipt')) {
				return 'This booking has no receipt file yet. Upload one, then try again.';
			}
			return 'The file is not ready yet. Open the document in BillMore and try again in a moment.';
		case 413:
			return 'Use a PDF or XML that is 4 MB or smaller.';
		case 415:
			return 'Set the file type to PDF or XML so it matches the file.';
		case 422:
			return 'The invoice data is not valid for this e-invoice format. Complete the document in BillMore, or choose PDF.';
		case 429:
			if (lower.includes('limit exceeded')) {
				return 'This key used up its 5,000 requests for today. Requests work again after 00:00 UTC. Set a trigger to poll every 15 minutes.';
			}
			return 'This key reached its request limit. Try again later, or set a trigger to poll every 15 minutes.';
		default:
			return 'Check the values in this node and try again.';
	}
}
