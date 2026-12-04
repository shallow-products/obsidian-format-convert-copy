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

interface ListLine {
	indent: number;
	tag: "ul" | "ol";
	content: string;
}

function createInlineTokenRegex(): RegExp {
	return /(\[([^\]]+)\]\(((?:[^()]|\([^()]*\))+)\)|`([^`]+)`|(?:\*\*\*|___)(?=\S)([\s\S]*?\S)(?:\*\*\*|___)|\*\*([\s\S]+?)\*\*|__([\s\S]+?)__|\*([^\s*](?:[\s\S]*?[^\s*])?)\*(?!\*)|_([^\s_](?:[\s\S]*?[^\s_])?)_(?![A-Za-z0-9_])|~~([\s\S]+?)~~|==([^\s=](?:[\s\S]*?[^\s=])?)==|<u>([\s\S]+?)<\/u>)/g;
}

/**
 * Converts inline Markdown (links, code, bold, italic, strikethrough, highlight, underline) to
 * Teams-compatible HTML. Text outside of markup is HTML-escaped.
 */
export function formatInlineTeamsHtml(text: string, depth = 0): string {
	if (!text) return "";
	if (depth > MAX_INLINE_DEPTH) return escapeHtml(text);

	const tokenRegex = createInlineTokenRegex();
	let lastIndex = 0;
	let html = "";
	let match: RegExpExecArray | null;
	const inner = (value: string) => formatInlineTeamsHtml(value, depth + 1);

	while ((match = tokenRegex.exec(text)) !== null) {
		const matchIndex = match.index;
		const fullMatch = match[0];
		const [, , linkTitle, linkUrl, code, boldItalic, boldAst, boldUnd, italicAst, italicUnd, strike, highlight, underline] =
			match;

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

		html += escapeHtml(text.slice(lastIndex, matchIndex));

		if (linkTitle !== undefined && linkUrl !== undefined) {
			const cleanUrl = linkUrl.trim();
			html += isSafeUrl(cleanUrl) ? `<a href="${escapeHtml(cleanUrl)}">${inner(linkTitle)}</a>` : inner(linkTitle);
		} else if (code !== undefined) {
			html += `<code>${escapeHtml(code)}</code>`;
		} else if (boldItalic !== undefined) {
			html += `<b><i>${inner(boldItalic)}</i></b>`;
		} else if (boldAst !== undefined || boldUnd !== undefined) {
			html += `<b>${inner(boldAst ?? boldUnd)}</b>`;
		} else if (italicAst !== undefined || italicUnd !== undefined) {
			html += `<i>${inner(italicAst ?? italicUnd)}</i>`;
		} else if (strike !== undefined) {
			html += `<del>${inner(strike)}</del>`;
		} else if (highlight !== undefined) {
			html += `<span style="${HIGHLIGHT_STYLE}">${inner(highlight)}</span>`;
		} else if (underline !== undefined) {
			html += `<u>${inner(underline)}</u>`;
		}

		lastIndex = matchIndex + fullMatch.length;
	}

	html += escapeHtml(text.slice(lastIndex));
	return html;
}

function formatCodeBlockHtml(code: string): string {
	return `<pre><code>${escapeHtml(code)}</code></pre>`;
}

function formatInlineCodeHtml(code: string): string {
	return `<code>${escapeHtml(code)}</code>`;
}

/**
 * Formats a table cell, keeping inline code and math as code.
 */
function formatTableCell(cell: string): string {
	const mathBlocks: string[] = [];
	const withMath = cell.replace(INLINE_MATH_REGEX, (_match: string, prefix: string, math: string) => {
		mathBlocks.push(formatInlineCodeHtml(`$${math}$`));
		return `${prefix}${CODE_MARK}${mathBlocks.length - 1}${CODE_MARK}`;
	});
	return restoreCodeBlocks(formatInlineTeamsHtml(withMath), mathBlocks);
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

function parseQuoteBlock(lines: string[], startIndex: number): { html: string; nextIndex: number } {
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
			return placeholder ? line : formatInlineTeamsHtml(line);
		})
		.join("<br>");
	return { html: `<blockquote>${body}</blockquote>`, nextIndex: j };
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

/**
 * Converts Markdown to rich-text HTML for pasting into Microsoft Teams.
 */
export function convertToTeamsHtml(md: string): string {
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
		(tableLines) => formatTableHtml(tableLines)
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
			parts.push(`<h${level}>${formatInlineTeamsHtml(heading[2])}</h${level}>`);
			i++;
		} else if (HR_REGEX.test(line)) {
			parts.push("<hr>");
			i++;
		} else if (QUOTE_REGEX.test(line)) {
			const parsed = parseQuoteBlock(lines, i);
			parts.push(parsed.html);
			i = parsed.nextIndex;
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
 * Plain-text fallback for apps that cannot read text/html: Markdown with Obsidian-specific
 * syntax (wikilinks, embeds, callouts, task checkboxes) resolved to readable text.
 */
export function convertToTeamsPlain(md: string): string {
	let text = resolveWikilinks(md);
	text = text.replace(CALLOUT_REGEX, (_match: string, type: string, title: string) => {
		const cleanTitle = title.trim();
		return cleanTitle ? `> **[${type.toUpperCase()}]** ${cleanTitle}` : `> **[${type.toUpperCase()}]**`;
	});
	text = text.replace(TASK_UNCHECKED_REGEX, "$1- ☐ $2");
	text = text.replace(TASK_CHECKED_REGEX, "$1- ☑ $2");
	return text.trim();
}
