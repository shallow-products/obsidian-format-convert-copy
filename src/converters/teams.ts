import { CODE_MARK, escapeHtml, extractCodeBlocks, isSafeUrl, resolveWikilinks, restoreCodeBlocks } from "./common";

/**
 * Microsoft Teams accepts rich text/html on paste (verified in the Teams desktop app, 2026-12).
 * Notes from that verification that shape this converter:
 * - Kept: <h1>-<h6>, <b>, <i>, <u>, <del>, <code>, <a>, nested <ul>/<ol>, <blockquote>,
 *   <pre><code> (indentation preserved), <table> with <thead>, <hr>, and inline
 *   background-color / color styles.
 * - Dropped: <s> (use <del>), <mark> (use background-color), <sub>/<sup>, <input type="checkbox">.
 * - <p> has no margins, so blank lines between paragraphs need an explicit empty paragraph.
 * - text-align on table cells is ignored in the message box.
 */

const HIGHLIGHT_STYLE = "background-color:#fff100";
const EMPTY_PARAGRAPH_HTML = "<p>&nbsp;</p>";

const CODE_PLACEHOLDER_REGEX = new RegExp(`^${CODE_MARK}(\\d+)${CODE_MARK}$`);
const HEADING_REGEX = /^(#{1,6})\s+(.*)$/;
const LIST_REGEX = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const QUOTE_REGEX = /^>\s?(.*)$/;
const HR_REGEX = /^(?:---+|\*\*\*+|___+)\s*$/;
const CALLOUT_REGEX = /^>[ \t]*\[!([A-Za-z]+)\][-+]?[ \t]*(.*)$/gm;
const TASK_UNCHECKED_REGEX = /^(\s*)[-*+]\s+\[ \]\s+(.*)$/gm;
const TASK_CHECKED_REGEX = /^(\s*)[-*+]\s+\[[xX]\]\s+(.*)$/gm;
const INLINE_MATH_REGEX = /(^|[^\\$])\$([^\s$](?:[^$\n]*?[^\s$])?)\$(?!\d|\$)/g;
const WORD_CHAR = /[A-Za-z0-9_]/;
const MAX_INLINE_DEPTH = 8;

// Text symbols for targets that drop the HTML structure (plain text and the Teams mobile app)
// ▪ and ▫ are shown as emoji on iOS, so levels 3 and 4 use triangles
const MOBILE_BULLETS = ["•", "◦", "▸", "▹"];
// Number marker guards in mobile HTML (a zero-width space before the number and a no-break space
// after it). Added while tracking down renumbered lists on iOS (2026-12); that renumbering turned
// out to come from the note itself, so these are kept only as a guard against list detection.
const NUMBER_PREFIX_HTML = "\u200B";
const NUMBER_SEPARATOR = "\u00A0";
const MOBILE_INDENT = "　";
const MOBILE_HR = "──────────";
const MOBILE_QUOTE_PREFIX = "│ ";
const TASK_ITEM_REGEX = /^[-*+]\s+\[([ xX])\]\s+(.*)$/;

interface ListLine {
	indent: number;
	tag: "ul" | "ol";
	content: string;
}

function createInlineTokenRegex(): RegExp {
	return /(\[([^\]]+)\]\(((?:[^()]|\([^()]*\))+)\)|`([^`]+)`|(?:\*\*\*|___)(?=\S)([\s\S]*?\S)(?:\*\*\*|___)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?!\*)|_([^\s_](?:[\s\S]*?[^\s_])?)_(?![A-Za-z0-9_])|~~([\s\S]+?)~~|==([^\s=](?:[\s\S]*?[^\s=])?)==|<u>([\s\S]+?)<\/u>)/g;
}

interface InlineToken {
	kind: "link" | "code" | "boldItalic" | "bold" | "italic" | "strike" | "highlight" | "underline";
	content: string;
	/** Trimmed link target (links only) */
	url?: string;
}

function toInlineToken(match: RegExpExecArray): InlineToken {
	const [, , linkTitle, linkUrl, code, boldItalic, boldAst, boldUnd, italicAst, italicUnd, strike, highlight, underline] =
		match;
	if (linkTitle !== undefined && linkUrl !== undefined) return { kind: "link", content: linkTitle, url: linkUrl.trim() };
	if (code !== undefined) return { kind: "code", content: code };
	if (boldItalic !== undefined) return { kind: "boldItalic", content: boldItalic };
	if (boldAst !== undefined || boldUnd !== undefined) return { kind: "bold", content: boldAst ?? boldUnd };
	if (italicAst !== undefined || italicUnd !== undefined) return { kind: "italic", content: italicAst ?? italicUnd };
	if (strike !== undefined) return { kind: "strike", content: strike };
	if (highlight !== undefined) return { kind: "highlight", content: highlight };
	return { kind: "underline", content: underline ?? "" };
}

/**
 * Finds inline Markdown tokens and renders them with renderToken; text between tokens goes
 * through renderText. Token contents are rendered recursively through `inner`.
 */
function renderInline(
	text: string,
	renderText: (value: string) => string,
	renderToken: (token: InlineToken, inner: (value: string) => string) => string,
	depth = 0
): string {
	if (!text) return "";
	if (depth > MAX_INLINE_DEPTH) return renderText(text);

	const tokenRegex = createInlineTokenRegex();
	const inner = (value: string) => renderInline(value, renderText, renderToken, depth + 1);
	let lastIndex = 0;
	let out = "";
	let match: RegExpExecArray | null;

	while ((match = tokenRegex.exec(text)) !== null) {
		const matchIndex = match.index;
		const fullMatch = match[0];
		const [, , , , , , , boldUnd, italicAst, italicUnd] = match;

		// Single-delimiter italics must not directly follow the same delimiter, and underscores
		// inside a word (snake_case) are not emphasis markers.
		// Checked here instead of with a lookbehind, which iOS before 16.4 does not support.
		const prev = matchIndex > 0 ? text[matchIndex - 1] : "";
		const next = text[matchIndex + fullMatch.length] ?? "";
		if (
			(italicAst !== undefined && prev === "*") ||
			(italicUnd !== undefined && WORD_CHAR.test(prev)) ||
			(boldUnd !== undefined && (WORD_CHAR.test(prev) || WORD_CHAR.test(next)))
		) {
			tokenRegex.lastIndex = matchIndex + 1;
			continue;
		}

		out += renderText(text.slice(lastIndex, matchIndex));
		out += renderToken(toInlineToken(match), inner);
		lastIndex = matchIndex + fullMatch.length;
	}

	out += renderText(text.slice(lastIndex));
	return out;
}

const INLINE_HTML_TAGS: Record<Exclude<InlineToken["kind"], "link" | "code">, [string, string]> = {
	boldItalic: ["<b><i>", "</i></b>"],
	bold: ["<b>", "</b>"],
	italic: ["<i>", "</i>"],
	strike: ["<del>", "</del>"],
	highlight: [`<span style="${HIGHLIGHT_STYLE}">`, "</span>"],
	underline: ["<u>", "</u>"],
};

/**
 * Converts inline Markdown (links, code, bold, italic, strikethrough, highlight, underline) to
 * Teams-compatible HTML. Text outside of markup is HTML-escaped.
 */
export function formatInlineTeamsHtml(text: string): string {
	return renderInline(text, escapeHtml, (token, inner) => {
		if (token.kind === "link") {
			const url = token.url ?? "";
			return isSafeUrl(url) ? `<a href="${escapeHtml(url)}">${inner(token.content)}</a>` : inner(token.content);
		}
		if (token.kind === "code") return formatInlineCodeHtml(token.content);
		const [open, close] = INLINE_HTML_TAGS[token.kind];
		return `${open}${inner(token.content)}${close}`;
	});
}

/**
 * Converts inline Markdown to plain text by removing the formatting markers.
 * Links become `title (url)`; unsafe links keep only their title.
 */
export function formatInlineTeamsText(text: string): string {
	return renderInline(
		text,
		(value) => value,
		(token, inner) => {
			if (token.kind === "code") return token.content;
			const content = inner(token.content);
			if (token.kind !== "link") return content;
			const url = token.url ?? "";
			if (!isSafeUrl(url)) return content;
			return content.trim() === url ? url : `${content} (${url})`;
		}
	);
}

function formatCodeBlockHtml(code: string): string {
	return `<pre><code>${escapeHtml(code)}</code></pre>`;
}

function formatInlineCodeHtml(code: string): string {
	return `<code>${escapeHtml(code)}</code>`;
}

/**
 * Formats a table cell with an inline formatter, keeping inline math out of it.
 */
function formatCellWithMath(cell: string, inline: (text: string) => string, formatMath: (math: string) => string): string {
	const mathBlocks: string[] = [];
	const withMath = cell.replace(INLINE_MATH_REGEX, (_match: string, prefix: string, math: string) => {
		mathBlocks.push(formatMath(math));
		return `${prefix}${CODE_MARK}${mathBlocks.length - 1}${CODE_MARK}`;
	});
	return restoreCodeBlocks(inline(withMath), mathBlocks);
}

function formatTableCell(cell: string): string {
	return formatCellWithMath(cell, formatInlineTeamsHtml, (math) => formatInlineCodeHtml(`$${math}$`));
}

function formatTableCellText(cell: string): string {
	return formatCellWithMath(cell, formatInlineTeamsText, (math) => math);
}

function splitTableRow(line: string): string[] {
	let trimmed = line.trim();
	if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
	if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
	return trimmed.split("|").map((cell) => cell.trim());
}

function cellAlignment(separator: string | undefined): string {
	if (!separator) return "";
	const left = separator.startsWith(":");
	const right = separator.endsWith(":");
	if (left && right) return ' style="text-align:center"';
	if (right) return ' style="text-align:right"';
	return "";
}

/**
 * Converts Markdown table lines (header, separator, rows) to an HTML table.
 */
function formatTableHtml(tableLines: string[]): string {
	const rows = tableLines.map(splitTableRow);
	const header = rows[0];
	const separators = rows[1] ?? [];
	const body = rows.slice(2);
	const colCount = Math.max(...rows.map((r) => r.length));
	const aligns = Array.from({ length: colCount }, (_v, c) => cellAlignment(separators[c]));

	const renderRow = (cells: string[], tag: "th" | "td") =>
		"<tr>" +
		Array.from({ length: colCount }, (_v, c) => `<${tag}${aligns[c]}>${formatTableCell(cells[c] ?? "")}</${tag}>`).join("") +
		"</tr>";

	const thead = `<thead>${renderRow(header, "th")}</thead>`;
	const tbody = body.length > 0 ? `<tbody>${body.map((r) => renderRow(r, "td")).join("")}</tbody>` : "";
	return `<table>${thead}${tbody}</table>`;
}

function indentWidth(raw: string): number {
	return raw.replace(/\t/g, "    ").length;
}

function isBlockStart(line: string): boolean {
	return (
		CODE_PLACEHOLDER_REGEX.test(line) ||
		HEADING_REGEX.test(line) ||
		LIST_REGEX.test(line) ||
		QUOTE_REGEX.test(line) ||
		HR_REGEX.test(line)
	);
}

function buildNestedListHtml(lines: ListLine[], startIndex: number, minIndent: number): [string, number] {
	let i = startIndex;
	let html = "";
	let currentTag: "ul" | "ol" | null = null;
	let buffer: string[] = [];

	const flush = () => {
		if (currentTag && buffer.length > 0) {
			html += `<${currentTag}>${buffer.join("")}</${currentTag}>`;
		}
		buffer = [];
	};

	while (i < lines.length && lines[i].indent >= minIndent) {
		if (lines[i].indent > minIndent) {
			const [nestedHtml, nextIndex] = buildNestedListHtml(lines, i, lines[i].indent);
			if (buffer.length > 0) {
				buffer[buffer.length - 1] = buffer[buffer.length - 1].replace(/<\/li>$/, `${nestedHtml}</li>`);
			} else {
				buffer.push(`<li>${nestedHtml}</li>`);
				currentTag = currentTag ?? lines[i].tag;
			}
			i = nextIndex;
			continue;
		}

		if (currentTag && currentTag !== lines[i].tag) {
			flush();
		}
		currentTag = lines[i].tag;
		buffer.push(`<li>${lines[i].content}</li>`);
		i++;
	}
	flush();

	return [html, i];
}

function parseListBlock(lines: string[], startIndex: number): { html: string; nextIndex: number } {
	const listLines: ListLine[] = [];
	let j = startIndex;
	while (j < lines.length) {
		const m = lines[j].match(LIST_REGEX);
		if (!m) break;
		listLines.push({
			indent: indentWidth(m[1]),
			tag: /\d/.test(m[2]) ? "ol" : "ul",
			content: formatInlineTeamsHtml(m[3]),
		});
		j++;
	}
	const minIndent = Math.min(...listLines.map((l) => l.indent));
	const [html] = buildNestedListHtml(listLines, 0, minIndent);
	return { html, nextIndex: j };
}

function parseQuoteBlock(lines: string[], startIndex: number, mobile: boolean): { html: string; nextIndex: number } {
	const quoteLines: string[] = [];
	let j = startIndex;
	while (j < lines.length) {
		const m = lines[j].match(QUOTE_REGEX);
		if (!m) break;
		// Nested quote markers (>>) are flattened into the same quote
		quoteLines.push(m[1].replace(/^(?:>\s?)+/, ""));
		j++;
	}
	const body = quoteLines
		.map((line) => {
			const placeholder = line.match(CODE_PLACEHOLDER_REGEX);
			const content = placeholder ? line : formatInlineTeamsHtml(line);
			return mobile ? MOBILE_QUOTE_PREFIX + content : content;
		})
		.join("<br>");
	return { html: mobile ? `<div>${body}</div>` : `<blockquote>${body}</blockquote>`, nextIndex: j };
}

function parseParagraphBlock(lines: string[], startIndex: number): { html: string; nextIndex: number } {
	const paraLines: string[] = [formatInlineTeamsHtml(lines[startIndex])];
	let j = startIndex + 1;
	while (j < lines.length && lines[j].trim() !== "" && !isBlockStart(lines[j])) {
		paraLines.push(formatInlineTeamsHtml(lines[j]));
		j++;
	}
	return { html: `<p>${paraLines.join("<br>")}</p>`, nextIndex: j };
}

export interface TeamsHtmlOptions {
	/**
	 * Use only markup that survives a paste into the Teams mobile app (verified on iOS, 2026-12).
	 * The app keeps bold, italic, underline, strikethrough, and links, but drops heading sizes,
	 * <hr>, blockquote styling, and backgrounds, flattens nested lists, and breaks tables into one
	 * cell per line. So headings become bold lines, and rules, quotes, lists, and tables are
	 * spelled out with text symbols.
	 */
	mobile?: boolean;
}

/**
 * Converts Markdown to rich-text HTML for pasting into Microsoft Teams.
 */
export function convertToTeamsHtml(md: string, options: TeamsHtmlOptions = {}): string {
	let text = resolveWikilinks(md);

	// Callouts (e.g. > [!NOTE] Title) become a quote with a bold label
	text = text.replace(CALLOUT_REGEX, (_match: string, type: string, title: string) => {
		const label = `**[${type.toUpperCase()}]**`;
		const cleanTitle = title.trim();
		return cleanTitle ? `> ${label} ${cleanTitle}` : `> ${label}`;
	});

	// Task lists: Teams drops <input type="checkbox">, so use ballot-box symbols
	text = text.replace(TASK_UNCHECKED_REGEX, "$1- ☐ $2");
	text = text.replace(TASK_CHECKED_REGEX, "$1- ☑ ~~$2~~");

	const extraction = extractCodeBlocks(
		text,
		(code) => formatCodeBlockHtml(code),
		(code) => formatInlineCodeHtml(code),
		(math) => formatCodeBlockHtml(`$$\n${math}\n$$`),
		(math) => formatInlineCodeHtml(`$${math}$`),
		(tableLines) =>
			options.mobile
				? `<div>${formatTableRows(tableLines, formatTableCell, (name) => `<b>${name}</b>`).join("<br>")}</div>`
				: formatTableHtml(tableLines)
	);
	const codeBlocks = extraction.blocks;
	const lines = extraction.text.split("\n");
	const parts: string[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];

		if (line.trim() === "") {
			i++;
			continue;
		}

		const heading = line.match(HEADING_REGEX);
		if (CODE_PLACEHOLDER_REGEX.test(line)) {
			parts.push(line);
			i++;
		} else if (heading) {
			const level = heading[1].length;
			parts.push(
				options.mobile
					? `<div><b>${formatInlineTeamsHtml(heading[2])}</b></div>`
					: `<h${level}>${formatInlineTeamsHtml(heading[2])}</h${level}>`
			);
			i++;
		} else if (HR_REGEX.test(line)) {
			parts.push(options.mobile ? `<div>${MOBILE_HR}</div>` : "<hr>");
			i++;
		} else if (QUOTE_REGEX.test(line)) {
			const parsed = parseQuoteBlock(lines, i, options.mobile === true);
			parts.push(parsed.html);
			i = parsed.nextIndex;
		} else if (LIST_REGEX.test(line) && options.mobile) {
			const { run, nextIndex } = collectListRun(lines, i);
			// One <div> per line; <div>, not <p>, so no empty paragraph is added before a following
			// paragraph.
			parts.push(formatListRun(run, formatInlineTeamsHtml, NUMBER_PREFIX_HTML).map((item) => `<div>${item}</div>`).join(""));
			i = nextIndex;
		} else if (LIST_REGEX.test(line)) {
			const parsed = parseListBlock(lines, i);
			parts.push(parsed.html);
			i = parsed.nextIndex;
		} else {
			const parsed = parseParagraphBlock(lines, i);
			// Teams renders <p> without margins, so separate consecutive paragraphs with an empty one
			if (parts.length > 0 && parts[parts.length - 1].startsWith("<p>")) {
				parts.push(EMPTY_PARAGRAPH_HTML);
			}
			parts.push(parsed.html);
			i = parsed.nextIndex;
		}
	}

	return restoreCodeBlocks(parts.join(""), codeBlocks).trim();
}

/**
 * Renders a table as one line per row (`• Header: value / Header: value`): text in a
 * proportional font cannot keep column alignment, and the Teams mobile app breaks HTML tables
 * into one cell per line.
 */
function formatTableRows(
	tableLines: string[],
	formatCell: (cell: string) => string,
	formatName: (name: string) => string = (name) => name
): string[] {
	const rows = tableLines.map(splitTableRow);
	const header = rows[0].map(formatCell);
	const body = rows.slice(2);
	if (body.length === 0) {
		return [header.map(formatName).join(" / ")];
	}
	return body.map((cells) => {
		const pairs = header.map((name, c) => {
			const value = formatCell(cells[c] ?? "");
			return name ? `${formatName(name)}: ${value}` : value;
		});
		return `${MOBILE_BULLETS[0]} ${pairs.join(" / ")}`;
	});
}

function formatTableText(tableLines: string[]): string {
	return formatTableRows(tableLines, formatTableCellText).join("\n");
}

/**
 * Collects the consecutive list lines starting at startIndex.
 */
function collectListRun(lines: string[], startIndex: number): { run: string[]; nextIndex: number } {
	let j = startIndex;
	while (j < lines.length && LIST_REGEX.test(lines[j])) j++;
	return { run: lines.slice(startIndex, j), nextIndex: j };
}

/**
 * Renders a run of list lines as text bullets (`•`/`◦`/`▸`/`▹`, numbers, `☐`/`☑`) indented with
 * full-width spaces. Used for plain text and for mobile HTML, where the Teams mobile app flattens
 * nested lists on paste but keeps the visible text.
 */
function formatListRun(listLines: string[], inline: (text: string) => string, numberPrefix = ""): string[] {
	const indents: number[] = [];
	// Next number per level. Like a rendered list (and Obsidian's reading view), a numbered list
	// starts at its first item's number and counts up, whatever numbers the later items carry.
	const counters: (number | undefined)[] = [];
	return listLines.map((line) => {
		const m = line.match(LIST_REGEX) as RegExpMatchArray;
		const indent = indentWidth(m[1]);
		while (indents.length > 0 && indents[indents.length - 1] > indent) indents.pop();
		if (indents.length === 0 || indents[indents.length - 1] < indent) indents.push(indent);
		const level = indents.length - 1;
		counters.length = level + 1;

		const task = line.trimStart().match(TASK_ITEM_REGEX);
		const numbered = /\d/.test(m[2]);
		// A bullet or task item ends the numbered list at its level
		if (!numbered) counters[level] = undefined;
		let body: string;
		if (task) {
			body = `${task[1] === " " ? "☐" : "☑"} ${inline(task[2])}`;
		} else if (numbered) {
			const number = counters[level] ?? parseInt(m[2], 10);
			counters[level] = number + 1;
			body = `${numberPrefix}${number}${m[2].slice(-1)}${NUMBER_SEPARATOR}${inline(m[3])}`;
		} else if (/^[☐☑] /.test(m[3])) {
			// Task items already converted to ballot boxes need no bullet
			body = inline(m[3]);
		} else {
			body = `${MOBILE_BULLETS[level % MOBILE_BULLETS.length]} ${inline(m[3])}`;
		}
		return MOBILE_INDENT.repeat(level) + body;
	});
}

/**
 * Converts Markdown to marker-free plain text, the text/plain fallback of the Teams format.
 *
 * Plain text is for apps that do not read text/html. The Teams mobile app is one of them (verified
 * on iOS, 2026-12): it pastes plain text as typed and never turns Markdown markers into
 * formatting, even after sending. The paste target picks the format, and text copied on one
 * device can be pasted on another, so this text is used on every platform: it drops the markers
 * and uses symbols that read well as-is.
 */
export function convertToTeamsPlain(md: string): string {
	let text = resolveWikilinks(md);

	text = text.replace(CALLOUT_REGEX, (_match: string, type: string, title: string) => {
		const cleanTitle = title.trim();
		return cleanTitle ? `> [${type.toUpperCase()}] ${cleanTitle}` : `> [${type.toUpperCase()}]`;
	});

	const extraction = extractCodeBlocks(
		text,
		(code) => code,
		(code) => code,
		(math) => math,
		(math) => math,
		(tableLines) => formatTableText(tableLines)
	);
	const codeBlocks = extraction.blocks;
	const lines = extraction.text.split("\n");
	const out: string[] = [];
	let i = 0;

	while (i < lines.length) {
		const line = lines[i];
		const heading = line.match(HEADING_REGEX);
		const quote = line.match(QUOTE_REGEX);

		if (CODE_PLACEHOLDER_REGEX.test(line)) {
			out.push(line);
		} else if (heading) {
			out.push(`【${formatInlineTeamsText(heading[2].trim())}】`);
		} else if (HR_REGEX.test(line)) {
			out.push(MOBILE_HR);
		} else if (quote) {
			const content = quote[1].replace(/^(?:>\s?)+/, "");
			out.push(MOBILE_QUOTE_PREFIX + formatInlineTeamsText(content));
		} else if (LIST_REGEX.test(line)) {
			const { run, nextIndex } = collectListRun(lines, i);
			out.push(...formatListRun(run, formatInlineTeamsText));
			i = nextIndex;
			continue;
		} else {
			out.push(line.trim() === "" ? "" : formatInlineTeamsText(line));
		}
		i++;
	}

	// Collapse runs of blank lines before restoring code, so blank lines inside code blocks survive
	return restoreCodeBlocks(out.join("\n").replace(/\n{3,}/g, "\n\n"), codeBlocks).trim();
}
