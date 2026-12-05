import { describe, expect, it } from "vitest";
import { convertMarkdown } from "../src/converters";
import {
	convertToTeamsHtml,
	convertToTeamsPlain,
	formatInlineTeamsHtml,
	formatInlineTeamsText,
} from "../src/converters/teams";

describe("Teams inline formatting", () => {
	it("uses tags that Teams keeps on paste", () => {
		expect(formatInlineTeamsHtml("~~gone~~")).toBe("<del>gone</del>");
		expect(formatInlineTeamsHtml("==marked==")).toBe('<span style="background-color:#fff100">marked</span>');
		expect(formatInlineTeamsHtml("<u>under</u>")).toBe("<u>under</u>");
	});

	it("does not treat intra-word underscores as emphasis", () => {
		expect(formatInlineTeamsHtml("snake_case_name")).toBe("snake_case_name");
		expect(formatInlineTeamsHtml("config__value__name")).toBe("config__value__name");
		expect(formatInlineTeamsHtml("_real italic_")).toBe("<i>real italic</i>");
	});

	it("escapes HTML outside of markup and drops unsafe links", () => {
		expect(formatInlineTeamsHtml("<script>x</script>")).toBe("&lt;script&gt;x&lt;/script&gt;");
		expect(formatInlineTeamsHtml("[t](javascript:alert(1))")).toBe("t");
		expect(formatInlineTeamsHtml('[t](https://example.com/?a="b")')).toBe(
			'<a href="https://example.com/?a=&quot;b&quot;">t</a>'
		);
	});
});

describe("Teams block conversion", () => {
	it("returns an empty string for empty input", () => {
		expect(convertToTeamsHtml("")).toBe("");
		expect(convertToTeamsHtml("\n\n")).toBe("");
	});

	it("nests a list that starts deeper than its following items", () => {
		const html = convertToTeamsHtml("    - deep\n- top");
		expect(html).toBe("<ul><li><ul><li>deep</li></ul></li><li>top</li></ul>");
	});

	it("renders a header-only table", () => {
		expect(convertToTeamsHtml("| A | B |\n| --- | --- |")).toBe(
			"<table><thead><tr><th>A</th><th>B</th></tr></thead></table>"
		);
	});

	it("leaves tables inside code fences as code", () => {
		const html = convertToTeamsHtml("```\n| A | B |\n| --- | --- |\n```");
		expect(html).toBe("<pre><code>| A | B |\n| --- | --- |</code></pre>");
	});

	it("keeps a blank line between consecutive paragraphs only", () => {
		expect(convertToTeamsHtml("A\n\nB")).toBe("<p>A</p><p>&nbsp;</p><p>B</p>");
		expect(convertToTeamsHtml("# H\n\nA")).toBe("<h1>H</h1><p>A</p>");
		expect(convertToTeamsHtml("A\n\n- item")).toBe("<p>A</p><ul><li>item</li></ul>");
	});

	it("flattens nested quote markers into one quote", () => {
		expect(convertToTeamsHtml("> one\n>> two")).toBe("<blockquote>one<br>two</blockquote>");
	});
});

describe("Teams format dispatch", () => {
	it("writes HTML with a plain-text fallback", () => {
		const result = convertMarkdown("**bold** [[Note|alias]]", "teams", false);
		expect(result.label).toBe("Microsoft Teams");
		expect(result.html).toBe("<p><b>bold</b> alias</p>");
		expect(result.text).toBe(convertToTeamsPlain("**bold** [[Note|alias]]"));
		expect(result.text).toBe("bold alias");
	});

	it("produces the same inline HTML on mobile", () => {
		expect(convertMarkdown("**a** _b_ ~~c~~", "teams", true).html).toBe(
			convertMarkdown("**a** _b_ ~~c~~", "teams", false).html
		);
	});

	it("renders lists as text bullets on mobile only", () => {
		expect(convertMarkdown("- a", "teams", false).html).toBe("<ul><li>a</li></ul>");
		expect(convertMarkdown("- a\n- b", "teams", true).html).toBe("<div>• a</div><div>• b</div>");
	});

	it("spells out headings, rules, quotes, and tables on mobile", () => {
		expect(convertToTeamsHtml("## T\nbody", { mobile: true })).toBe("<div><b>T</b></div><p>body</p>");
		expect(convertToTeamsHtml("---", { mobile: true })).toBe("<div>──────────</div>");
		expect(convertToTeamsHtml("> a\n> **b**", { mobile: true })).toBe("<div>│ a<br>│ <b>b</b></div>");
		expect(convertToTeamsHtml("| A | B |\n| --- | --- |\n| `x` | $y$ |", { mobile: true })).toBe(
			"<div>• <b>A</b>: <code>x</code> / <b>B</b>: <code>$y$</code></div>"
		);
	});

	it("renders text lists with nesting, numbers, and tasks", () => {
		const md = "- **a**\n  - b\n    - c\n1. one\n   - x\n- [ ] todo\n- [x] done\n\nafter";
		expect(convertToTeamsHtml(md, { mobile: true })).toBe(
			"<div>• <b>a</b></div><div>\u3000◦ b</div><div>\u3000\u3000▸ c</div><div>\u200B1.\u00A0one</div><div>\u3000◦ x</div><div>☐ todo</div><div>☑ <del>done</del></div><p>after</p>"
		);
	});

	it("uses the same marker-free plain text on every platform", () => {
		expect(convertMarkdown("**bold**", "teams", true).text).toBe("bold");
		expect(convertMarkdown("**bold**", "teams", false).text).toBe("bold");
	});
});

describe("Teams plain text", () => {
	it("removes inline markers", () => {
		expect(formatInlineTeamsText("**b** _i_ ***bi*** ~~s~~ ==h== <u>u</u> `c`")).toBe("b i bi s h u c");
	});

	it("keeps snake_case and literal characters", () => {
		expect(formatInlineTeamsText("snake_case_name config__value__name 1 < 2")).toBe(
			"snake_case_name config__value__name 1 < 2"
		);
	});

	it("expands links and drops unsafe targets", () => {
		expect(formatInlineTeamsText("[**Docs**](https://example.com/a_b)")).toBe("Docs (https://example.com/a_b)");
		expect(formatInlineTeamsText("[https://example.com](https://example.com)")).toBe("https://example.com");
		expect(formatInlineTeamsText("[t](javascript:alert(1))")).toBe("t");
	});

	it("converts block structure", () => {
		const md = "# Title\n\n- a\n  - b\n    - c\n1. one\n- [ ] todo\n- [x] **done**\n\n> quote\n\n---\nend";
		expect(convertToTeamsPlain(md)).toBe(
			"【Title】\n\n• a\n\u3000◦ b\n\u3000\u3000▸ c\n1.\u00A0one\n☐ todo\n☑ done\n\n│ quote\n\n──────────\nend"
		);
	});

	it("converts callouts without markers", () => {
		expect(convertToTeamsPlain("> [!NOTE]- Title\n> body")).toBe("│ [NOTE] Title\n│ body");
	});

	it("keeps code and math verbatim without fences or delimiters", () => {
		expect(convertToTeamsPlain("```py\nif x:\n\n\n\n    y = **z**\n```")).toBe("if x:\n\n\n\n    y = **z**");
		expect(convertToTeamsPlain("$$\nA = r^2\n$$")).toBe("A = r^2");
		expect(convertToTeamsPlain("a $x_1$ b, costs $100 and $200")).toBe("a x_1 b, costs $100 and $200");
	});

	it("renders tables as one line per row", () => {
		expect(convertToTeamsPlain("| A | B |\n| :-- | --: |\n| **x** | `y` |\n| 1 | |")).toBe(
			"• A: x / B: y\n• A: 1 / B:"
		);
		expect(convertToTeamsPlain("| A | B |\n| --- | --- |")).toBe("A / B");
	});

	it("returns an empty string for empty input", () => {
		expect(convertToTeamsPlain("\n\n")).toBe("");
	});

	it("numbers lists like the reading view, from each list's first number", () => {
		const md = "1. a\n   2. b\n   3. c\n4. d\n   - x\n5. e\n- y\n3) f\n3) g";
		expect(convertToTeamsPlain(md)).toBe(
			"1.\u00A0a\n\u30002.\u00A0b\n\u30003.\u00A0c\n2.\u00A0d\n\u3000◦ x\n3.\u00A0e\n• y\n3)\u00A0f\n4)\u00A0g"
		);
	});
});
