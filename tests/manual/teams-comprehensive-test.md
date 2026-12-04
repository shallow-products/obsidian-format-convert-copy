# Comprehensive Manual Test Suite: Microsoft Teams Format

This note contains a complete collection of Markdown syntaxes and edge cases for manually testing the **Format Convert: Copy for Microsoft Teams** feature.

The Teams format writes rich `text/html` to the clipboard. Paste it into the Teams message box and check that each item renders as described in parentheses.

On mobile, the plugin copies rendered rich text: the Teams mobile app keeps bold, italic, strikethrough, underline, and links (highlight is dropped). When the Teams mobile app gets only the plain text (for example, copied on a desktop through a shared clipboard), formatting markers are removed: check that no Markdown markers remain and that the structure stays readable (`【Heading】`, `•` bullets, `☐`/`☑`, `│` quotes, `title (url)` links, one line per table row).

Testers may copy the contents of this file or place this note anywhere in their Obsidian vault.

---

# Heading 1 (Must render as the largest heading)
## Heading 2 (Must render as a bold heading)
### Heading 3 (Must render as a smaller bold heading)
#### Heading 4 (Must render as a small bold heading)

---

## 1. Inline Formatting
- **Bold**: **Double asterisk bold** and __double underscore bold__ (must render bold)
- *Italic*: *Asterisk italic* and _underscore italic_ (must render italic)
- ***Bold italic***: ***Triple asterisk*** (must render bold and italic)
- ~~Strikethrough~~: ~~Double tilde strike~~ (must render with a line through it)
- <u>Underline</u>: <u>Underlined HTML text</u> (must render underlined)
- ==Highlight==: ==Highlighted text== (must render with a highlight background)
- `Inline Code`: `const status = "ok";` (must render as inline code)
- Hyperlink: [Example Site](https://example.com) (must render as a clickable link titled `Example Site`)
- Formatted link title: [**Bold link**](https://example.com/docs) (must render as a bold clickable link)
- Underscore in URL: [API Documentation](https://example.com/api_v1_endpoint) (link target must keep its underscores)
- Balanced parentheses in URL: [Wiki Page](https://example.com/wiki/Item_(term)) (link target must end with `(term)`)
- Snake_case text: `order_id_code` or unquoted user_account_id and intra-word config__value__name (must not italicize or bold)
- HTML special characters: 1 < 2 && 3 > 2 (must render as literal text)
- Unsafe link: [Click me](javascript:alert(1)) (must render as plain text `Click me` without a link)

---

## 2. Lists
- Level 1 bullet item A
  - Level 2 nested item B
    - Level 3 nested item C
      - Level 4 nested item D
- Level 1 bullet item E

1. Step 1
   1. Substep 1-1
   2. Substep 1-2
2. Step 2
   - Mixed bullet under a numbered item

- Tab-indented parent
	- Tab-indented child (must nest one level)

---

## 3. Checklists / Task Lists
- [ ] Incomplete task item (must render as `☐ Incomplete task item`)
- [x] Completed task item (must render as `☑` followed by struck-through text)
- [ ] Task with **bold** and `code`
  - [ ] Nested subtask (must nest under the previous task)

---

## 4. Blockquotes & Obsidian Callouts
> Standard quote line one.
> Standard quote line two (must stay in the same quote block on a new line).

> [!NOTE] Release Update
> Obsidian Callout syntax with title.
> Must render as a quote that starts with bold `[NOTE]` and the title.

> [!WARNING]
> Warning callout without title (must start with bold `[WARNING]`).

> [!TIP]- Foldable callout
> The fold marker must not appear in the output.

---

## 5. Code Blocks
```python
def greet(name: str) -> str:
    """Indentation must be preserved."""
    return f"Hello, {name}!"

print(greet("Alice"))
```

```
Plain code block without a language tag.
    Indented line with <html> & special characters.
```

---

## 6. Tables (Must render as a real Teams table)
| Product | Category | Price | Status |
| :--- | :---: | ---: | :--- |
| Espresso Roast | Coffee Beans | $18.00 | **Available** |
| Matcha Powder | Tea | $24.50 | `in_stock` |
| 基本設計 | 進捗状況 | $0.00 | 完了 |
| Inline math | $x_1$ | [Link](https://example.com) | ~~Discontinued~~ |

---

## 7. Math, Wikilinks & Embeds
- Inline math: $x_1 * y_1 = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$ (must render as inline code)
- Currency amounts: costs $100 and $200 today (must stay plain text, not code)
- Block math (must render as a code block):
$$
A = \pi r^2
$$
- Wikilink alias: [[Meeting Notes|Team Standup]] (must render as `Team Standup`)
- Plain wikilink: [[Project Plan]] (must render as `Project Plan`)
- Embedded attachment: ![[receipt.pdf]] (must render as `[attachment: receipt.pdf]`)
- Embedded image: ![[diagram.png]] (must render as `[image: diagram.png]`)

---

## 8. Paragraphs & Horizontal Rules
First paragraph line.
Second line of the same paragraph (must appear on its own line).

Separate paragraph after a blank line.

***

Text after a horizontal rule (a divider line must appear above).
