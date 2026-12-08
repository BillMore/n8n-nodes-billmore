/**
 * Reads the file name from a Content-Disposition header.
 * Prefers the UTF-8 form (`filename*=UTF-8''...`) and falls back to `filename=`.
 * Folder parts and control characters are removed, because later nodes may
 * write the file to disk under this name.
 */
export function fileNameFromDisposition(header: string | undefined, fallback: string): string {
	if (!header) return fallback;

	const extended = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header);
	if (extended?.[1]) {
		const raw = extended[1].trim().replace(/^"|"$/g, '');
		try {
			return safeFileName(decodeURIComponent(raw), fallback);
		} catch {
			return safeFileName(raw, fallback);
		}
	}

	const plain = /filename\s*=\s*"?([^";]+)"?/i.exec(header);
	return safeFileName(plain?.[1] ?? '', fallback);
}

function safeFileName(name: string, fallback: string): string {
	const base = name.split(/[\\/]/).pop() ?? '';
	const clean = Array.from(base)
		.filter((char) => {
			const code = char.charCodeAt(0);
			return code > 31 && code !== 127;
		})
		.join('')
		.trim();
	return clean && !/^\.+$/.test(clean) ? clean : fallback;
}
