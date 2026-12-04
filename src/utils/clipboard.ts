import { Notice, Platform } from "obsidian";
import { t } from "../i18n";

/**
 * Writes every given MIME type to the clipboard in a single operation by handling a synthetic
 * `copy` event. Returns true only when the handler actually ran and the copy command succeeded.
 */
function writeViaCopyEvent(formats: Record<string, string>): boolean {
	try {
		const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
		let handled = false;
		const onCopy = (event: ClipboardEvent) => {
			if (!event.clipboardData) return;
			for (const [mime, content] of Object.entries(formats)) {
				event.clipboardData.setData(mime, content);
			}
			event.preventDefault();
			// Stop the focused editor's own copy handler from adding a stray text/html of its selection
			event.stopImmediatePropagation();
			handled = true;
		};
		doc.addEventListener("copy", onCopy, true);
		try {
			return doc.execCommand("copy") && handled;
		} finally {
			doc.removeEventListener("copy", onCopy, true);
		}
	} catch (error) {
		console.warn("format-convert-copy: copy event write failed, trying standard clipboard", error);
		return false;
	}
}

// Fixed styles so the copied rich text does not carry the Obsidian theme's colors and fonts.
// Black is what Teams itself writes for default text, so it follows the receiver's light/dark theme.
const RENDERED_COPY_STYLE =
	"position:fixed;top:0;left:-10000px;width:600px;color:#000000;background:transparent;" +
	"font-family:system-ui;font-size:17px;white-space:normal;user-select:text;-webkit-user-select:text;";

/**
 * Copies HTML the way a person copies a selection: renders it off-screen, selects it, and runs the
 * native copy command without overriding the clipboard data. The OS then writes its own rich
 * formats (on iOS, an attributed string / RTF next to HTML and plain text). The Teams mobile app
 * reads those but ignores the text/html that ClipboardItem writes (verified on iOS, 2026-12).
 * Returns true only when the copy command succeeded.
 */
function writeViaRenderedSelection(html: string): boolean {
	const doc = typeof activeDocument !== "undefined" ? activeDocument : document;
	const selection = doc.defaultView?.getSelection();
	if (!selection || !doc.body || typeof DOMParser === "undefined") return false;

	const savedRanges: Range[] = [];
	for (let i = 0; i < selection.rangeCount; i++) savedRanges.push(selection.getRangeAt(i));
	const active = doc.activeElement as HTMLElement | null;
	const focused = active && active !== doc.body && typeof active.blur === "function" ? active : null;

	const container = doc.createElement("div");
	container.setAttribute("aria-hidden", "true");
	container.setAttribute("style", RENDERED_COPY_STYLE);
	// DOMParser documents are inert (no script execution); the HTML comes from our own converters
	const parsed = new DOMParser().parseFromString(html, "text/html");
	for (const node of Array.from(parsed.body.childNodes)) {
		container.appendChild(doc.importNode(node, true));
	}
	// Theme CSS can make <b> semibold (600), which the Teams mobile app does not treat as bold
	// (verified on iOS, 2026-12), so pin the weights and styles the OS reads as font traits
	if (typeof container.querySelectorAll === "function") {
		container.querySelectorAll<HTMLElement>("b, strong, th").forEach((el) => (el.style.fontWeight = "bold"));
		container.querySelectorAll<HTMLElement>("i, em").forEach((el) => (el.style.fontStyle = "italic"));
	}

	// Keep other copy handlers (e.g. the focused editor) from rewriting the clipboard data,
	// without preventing the native copy itself
	const onCopy = (event: Event) => event.stopImmediatePropagation();

	doc.body.appendChild(container);
	doc.addEventListener("copy", onCopy, true);
	try {
		// A focused editor would otherwise receive the copy and copy its own content
		focused?.blur();
		const range = doc.createRange();
		range.selectNodeContents(container);
		selection.removeAllRanges();
		selection.addRange(range);
		return doc.execCommand("copy");
	} catch (error) {
		console.warn("format-convert-copy: rendered selection copy failed, trying standard clipboard", error);
		return false;
	} finally {
		doc.removeEventListener("copy", onCopy, true);
		selection.removeAllRanges();
		container.remove();
		for (const range of savedRanges) selection.addRange(range);
		focused?.focus({ preventScroll: true });
	}
}

export interface CopyOptions {
	/**
	 * On mobile, copy the HTML through a rendered selection first so the OS writes its native
	 * rich-text formats. For targets that ignore text/html on mobile (the Teams mobile app).
	 */
	renderedSelectionOnMobile?: boolean;
}

/**
 * Copies text (and HTML / custom MIME types where supported) to the OS clipboard.
 * Performs optimal fallback handling across mobile (iOS / Android) and desktop environments.
 */
export async function copyToClipboard(
	text: string,
	label: string,
	html?: string,
	showNotification: boolean = true,
	customMimeTypes?: Record<string, string>,
	options: CopyOptions = {}
): Promise<boolean> {
	const notifySuccess = (message: string) => {
		if (showNotification) {
			new Notice(message);
		}
	};

	// 1. Custom MIME types (e.g., slack/texty for Desktop Slack native clipboard)
	// Electron's clipboard.writeBuffer replaces the whole clipboard on every call, so multiple formats
	// cannot coexist that way. Writing through a DOM copy event stores every format in one operation,
	// letting the paste target pick the richest format it understands (slack/texty) or fall back to text/plain.
	if (customMimeTypes && Object.keys(customMimeTypes).length > 0) {
		if (!Platform.isMobile) {
			const formats: Record<string, string> = { "text/plain": text, ...customMimeTypes };
			if (html) formats["text/html"] = html;
			if (writeViaCopyEvent(formats)) {
				notifySuccess(t("noticeCopied", { format: label }));
				return true;
			}
		}
	}

	// 2. Rich text write (HTML + Plain Text) for Slack and other rich-text editors
	if (html) {
		// Method M: Mobile native rich copy through a rendered selection (Teams mobile app)
		if (Platform.isMobile && options.renderedSelectionOnMobile && writeViaRenderedSelection(html)) {
			notifySuccess(t("noticeCopied", { format: label }));
			return true;
		}

		// Method A: Desktop Electron clipboard (synchronous rich write)
		if (!Platform.isMobile) {
			try {
				const windowWithRequire = (typeof activeWindow !== "undefined" ? activeWindow : window) as unknown as {
					require?: (module: string) => { clipboard?: { write?: (data: { text: string; html?: string }) => void } };
				};
				const electron = typeof windowWithRequire.require === "function" ? windowWithRequire.require("electron") : null;

				if (electron?.clipboard && typeof electron.clipboard.write === "function") {
					electron.clipboard.write({ text, html });
					notifySuccess(t("noticeCopied", { format: label }));
					return true;
				}
			} catch {
				// Proceed to Web Clipboard API
			}
		}

		// Method B: Modern Async Clipboard API with ClipboardItem (iOS 13.4+, Android, Chrome/Safari)
		try {
			if (typeof ClipboardItem !== "undefined" && navigator.clipboard && navigator.clipboard.write) {
				const item = new ClipboardItem({
					"text/plain": new Blob([text], { type: "text/plain" }),
					"text/html": new Blob([html], { type: "text/html" }),
				});
				await navigator.clipboard.write([item]);
				notifySuccess(t("noticeCopied", { format: label }));
				return true;
			}
		} catch (clipboardItemError) {
			console.warn("format-convert-copy: ClipboardItem write failed, falling back to plain text", clipboardItemError);
		}
	}

	// 3. Plain text fallback (for plain text formats like raw Markdown or when rich text write fails)
	try {
		if (navigator.clipboard && navigator.clipboard.writeText) {
			await navigator.clipboard.writeText(text);
			notifySuccess(
				html
					? t("noticeCopiedSimple", { format: label })
					: t("noticeCopied", { format: label })
			);
			return true;
		}
	} catch (error) {
		console.warn("format-convert-copy: writeText failed", error);
	}

	new Notice(t("noticeFailed"));
	return false;
}
