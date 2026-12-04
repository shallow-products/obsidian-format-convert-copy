import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { convertToTeamsHtml, convertToTeamsPlain } from "../src/converters/teams";

const PRIVATE_USE = /[-]/;

describe("Microsoft Teams Format Automated Testing & Snapshot", () => {
	const fixturePath = path.resolve(__dirname, "manual/teams-comprehensive-test.md");
	const content = fs.readFileSync(fixturePath, "utf-8");

	it("converts tests/manual/teams-comprehensive-test.md to Teams HTML and matches snapshot", () => {
		const html = convertToTeamsHtml(content);

		// Headings keep their level
		expect(html).toContain("<h1>Heading 1 (Must render as the largest heading)</h1>");
		expect(html).toContain("<h4>Heading 4 (Must render as a small bold heading)</h4>");

		// Inline styles use tags that Teams keeps (<del>, not <s>; background-color, not <mark>)
		expect(html).toContain("<b>Double asterisk bold</b>");
		expect(html).toContain("<b>double underscore bold</b>");
		expect(html).toContain("<i>Asterisk italic</i>");
		expect(html).toContain("<i>underscore italic</i>");
		expect(html).toContain("<b><i>Triple asterisk</i></b>");
		expect(html).toContain("<del>Double tilde strike</del>");
		expect(html).toContain("<u>Underlined HTML text</u>");
		expect(html).toContain('<span style="background-color:#fff100">Highlighted text</span>');
		expect(html).not.toMatch(/<s>|<mark>|<input/);

		// Links
		expect(html).toContain('<a href="https://example.com">Example Site</a>');
		expect(html).toContain('<a href="https://example.com/docs"><b>Bold link</b></a>');
		expect(html).toContain('href="https://example.com/api_v1_endpoint"');
		expect(html).toContain('href="https://example.com/wiki/Item_(term)"');
		expect(html).not.toContain("javascript:");

		// snake_case and special characters
		expect(html).toContain("user_account_id");
		expect(html).toContain("config__value__name");
		expect(html).toContain("1 &lt; 2 &amp;&amp; 3 &gt; 2");

		// Lists nest as real HTML lists
		expect(html).toContain("<li>Level 3 nested item C<ul><li>Level 4 nested item D</li></ul></li>");
		expect(html).toContain("<ol><li>Substep 1-1</li><li>Substep 1-2</li></ol>");
		expect(html).toContain("<li>Tab-indented parent<ul><li>Tab-indented child (must nest one level)</li></ul></li>");

		// Checklists
		expect(html).toContain("☐ Incomplete task item");
		expect(html).toContain("☑ <del>Completed task item (must render as `☑` followed by struck-through text)</del>".replace(/`☑`/, "<code>☑</code>"));

		// Quotes and callouts
		expect(html).toContain(
			"<blockquote>Standard quote line one.<br>Standard quote line two (must stay in the same quote block on a new line).</blockquote>"
		);
		expect(html).toContain("<blockquote><b>[NOTE]</b> Release Update<br>");
		expect(html).toContain("<blockquote><b>[WARNING]</b><br>");
		expect(html).toContain("<b>[TIP]</b> Foldable callout");

		// Code blocks keep indentation and escape HTML
		expect(html).toContain("<pre><code>def greet(name: str) -&gt; str:\n    &quot;&quot;&quot;Indentation must be preserved.");
		expect(html).toContain("    Indented line with &lt;html&gt; &amp; special characters.");

		// Tables render as real tables with alignment and inline formatting in cells
		expect(html).toContain('<th>Product</th><th style="text-align:center">Category</th><th style="text-align:right">Price</th>');
		expect(html).toContain("<td><b>Available</b></td>");
		expect(html).toContain("<td><code>in_stock</code></td>");
		expect(html).toContain("<td>基本設計</td>");
		expect(html).toContain('<td style="text-align:center"><code>$x_1$</code></td>');
		expect(html).toContain('<td><del>Discontinued</del></td>');

		// Math, currency, wikilinks, embeds
		expect(html).toContain("<code>$x_1 * y_1 = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}$</code>");
		expect(html).toContain("costs $100 and $200 today");
		expect(html).toContain("<pre><code>$$\nA = \\pi r^2\n$$</code></pre>");
		expect(html).toContain("Team Standup");
		expect(html).not.toContain("[[");
		expect(html).toContain("[attachment: receipt.pdf]");
		expect(html).toContain("[image: diagram.png]");

		// Paragraphs and rules
		expect(html).toContain("<p>First paragraph line.<br>Second line of the same paragraph (must appear on its own line).</p>");
		expect(html).toContain("<hr>");
		expect(html).toContain("(must appear on its own line).</p><p>&nbsp;</p><p>Separate paragraph after a blank line.</p>");

		expect(html).not.toMatch(PRIVATE_USE);
		expect(html).toMatchSnapshot();
	});

	it("produces a marker-free plain-text fallback without HTML", () => {
		const text = convertToTeamsPlain(content);

		expect(text).not.toMatch(/<(?:b|i|p|del|span|table|blockquote|pre|code|h[1-6])[ >]/);

		expect(text).toContain("【Heading 1 (Must render as the largest heading)】");
		expect(text).toContain("Bold: Double asterisk bold and double underscore bold");
		expect(text).toContain("Example Site (https://example.com)");
		expect(text).toContain("Wiki Page (https://example.com/wiki/Item_(term))");
		expect(text).toContain("user_account_id and intra-word config__value__name");
		expect(text).toContain("\u3000\u3000\u3000▹ Level 4 nested item D");
		expect(text).toContain("\u3000◦ Tab-indented child");
		expect(text).toContain("☑ Completed task item");
		expect(text).toContain("│ [NOTE] Release Update");
		expect(text).toContain('    """Indentation must be preserved."""');
		expect(text).toContain("• Product: Espresso Roast / Category: Coffee Beans / Price: $18.00 / Status: Available");
		expect(text).toContain("Inline math: x_1 * y_1");
		expect(text).toContain("costs $100 and $200 today");
		expect(text).toContain("──────────");
		expect(text).not.toMatch(/\*\*|~~|==|```|\[\[|^#+ |^> /m);
		expect(text).not.toMatch(PRIVATE_USE);
		expect(text).toMatchSnapshot();
	});
});
