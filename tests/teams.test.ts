import { describe, expect, it } from "vitest";
import { convertMarkdown } from "../src/converters";
import { convertToTeamsHtml, convertToTeamsPlain, formatInlineTeamsHtml } from "../src/converters/teams";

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
		expect(result.text).toBe("**bold** alias");
	});

	it("produces the same output on mobile", () => {
		expect(convertMarkdown("# T", "teams", true).html).toBe(convertMarkdown("# T", "teams", false).html);
	});
});
