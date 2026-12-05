# Format Convert Copy

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Build & Test](https://github.com/shallow-products/obsidian-format-convert-copy/actions/workflows/build-test.yml/badge.svg)](https://github.com/shallow-products/obsidian-format-convert-copy/actions/workflows/build-test.yml)
[![Latest Release](https://img.shields.io/github/v/release/shallow-products/obsidian-format-convert-copy)](https://github.com/shallow-products/obsidian-format-convert-copy/releases/latest)
[![Obsidian](https://img.shields.io/badge/Obsidian-Desktop%20%26%20Mobile-7C3AED.svg)](https://obsidian.md)

**Format Convert Copy** is a lightning-fast Obsidian plugin that converts selected Markdown text or active notes into **Slack**, **Discord**, **WhatsApp**, and **Microsoft Teams** formats—or copies clean raw Markdown—with a single tap or shortcut.

Designed from the ground up for seamless cross-platform usage across **Desktop (macOS, Windows, Linux)** and **Mobile (iOS, Android)**.

**English** | [日本語](./README.ja.md)

---

## Features

- 🌐 **Multilingual Support (i18n)**: Automatically detects Obsidian's UI language to provide a native interface in English (default) and Japanese.
- 🚀 **One-Tap Multi-Platform Copy**:
  - **Slack**: On desktop, writes Slack's internal Quill Delta format (`slack/texty`) for native code blocks, 5-level nested lists, blockquotes, and formatting. On mobile, writes HTML for the Slack mobile app (5-level nested lists, bold, italic, strikethrough, links), with a plain-text fallback.
  - **Discord**: Full Discord Markdown conversion (`**bold**`, `*italic*`, `__underline__`, `~~strike~~`, code fences).
  - **WhatsApp**: WhatsApp-specific formatting (`*bold*`, `_italic_`, `~strike~`, expanded link syntax).
  - **Microsoft Teams**: Rich text (`text/html`) that Teams desktop pastes natively: headings, nested lists, quotes, code blocks, real tables, highlights (`==text==`), and links. The Teams mobile app supports less; see [Microsoft Teams on mobile](#microsoft-teams-on-mobile).
  - **Raw Markdown**: Cleanly copy active note or selection without formatting modifications.
- 📱 **Built for Mobile Ergonomics (iOS & Android)**:
  - **Mobile Navigation Bar**: Direct copy buttons or full format selection menu.
  - **Mobile Keyboard Toolbar**: Distinct, recognizable icons (`share-2`, `message-square`, `message-circle`, `users`, `file-text`, `copy`) for one-tap toolbar access.
  - **File Explorer Long-Press**: Convert entire notes directly from file lists without opening them.
- 📐 **Automatic Markdown Table Formatting**:
  - For Slack, Discord, and WhatsApp, aligns columns and formats Markdown tables into monospace code blocks so tables do not misalign in chat apps. (Microsoft Teams gets real tables instead.)
  - Full support for CJK (Japanese, Chinese, Korean) double-width character alignment.
- 🧮 **LaTeX / MathJax Protection**:
  - Inline math (`$...$`) and block math (`$$...$$`) are protected against accidental formatting (prevents subscripts `_` and asterisks `*` from corrupting formulas).
- 🖼️ **Embed & Attachment Normalization**:
  - Wikilink embeds (`![[screenshot.png|300]]`, `![[document.pdf]]`) are cleanly converted to readable placeholders (`[image: screenshot.png]`, `[attachment: document.pdf]`).
- 🔒 **Security First (URL Scheme Sanitization)**:
  - Validates URL schemes in links, blocking dangerous protocols like `javascript:` and `data:`.
- 🔔 **Customizable Notification**:
  - Toggle copy success toast notifications on or off for seamless, uninterrupted workflows. Error notifications will always be displayed.
- 🎯 **Smart Empty Selection**:
  - Configurable behavior when no text is selected: copy the **entire note** or just the **current cursor line**.

---

## Syntax Conversion Comparison

| Obsidian Syntax | Slack (Desktop: texty / Mobile: HTML) | Discord | WhatsApp | Microsoft Teams (Desktop: HTML) |
| :--- | :--- | :--- | :--- | :--- |
| `**Bold**` / `__Bold__` | `*Bold*` / `<b>Bold</b>` | `**Bold**` | `*Bold*` | `<b>Bold</b>` |
| `*Italic*` / `_Italic_` | `_Italic_` / `<i>Italic</i>` | `*Italic*` | `_Italic_` | `<i>Italic</i>` |
| `~~Strikethrough~~` | `~Strikethrough~` / `<s>...</s>` | `~~Strikethrough~~` | `~Strikethrough~` | `<del>Strikethrough</del>` |
| `<u>Underline</u>` | Plain text / `<u>Underline</u>` | `__Underline__` (native underline) | Plain text (stripped) | `<u>Underline</u>` |
| `# Heading` | `*Heading*` / `<b>Heading</b>` | `#..### Heading` (preserved) / `####..######` (bold fallback) | `*Heading*` (bold fallback) | `<h1>`..`<h6>` (native headings) |
| `1. Numbered List` | `1. Item` (5-level nested list) | `1. Item` | `1. Item` | `<ol>` (nested list) |
| `- Bullet` / `* Bullet` | `• Bullet` / `<ul><li>` (5-level nested list) | `- Bullet` (indentation kept) | `- Bullet` (indentation kept; WhatsApp shows nested items flat) | `<ul>` (nested list) |
| `- [ ] Task` | `☐ Task` | `☐ Task` | `☐ Task` | `☐ Task` |
| `- [x] Done` | `☑ Done` | `☑ ~~Done~~` (strikethrough) | `☑ Done` | `☑ <del>Done</del>` (strikethrough) |
| `` `Inline Code` `` | `` `code` `` / `<code>code</code>` | `` `code` `` | `` `code` `` | `<code>code</code>` |
| ```` ```Code Block``` ```` | Native block (Desktop) / ```` ``` ```` fenced text (Mobile) | Native code block (```` ``` ````) | Monospace block (```` ``` ````) | `<pre><code>` (native code block) |
| `> Quote` | Native quote (Desktop) / `> Quote` text (Mobile) | `> Quote` (native quote) | `> Quote` (native quote) | `<blockquote>` (native quote) |
| `> [!NOTE] Callout` | Bold-titled quote (Desktop) / `> ` + bold `[NOTE]` text (Mobile) | `> **[NOTE]**` (or `> **[Title]**`) | `> *[NOTE]*` (or `> *[Title]*`) | `<blockquote><b>[NOTE]</b>` |
| `[Title](url)` | `<url\|Title>` / `<a href="...">` | `[Title](url)` | `Title (url)` (auto-expanded) | `<a href="...">` |
| `[[Note\|Alias]]` | `Alias` | `Alias` | `Alias` | `Alias` |
| `![[image.png\|300]]` | `[image: image.png]` | `[image: image.png]` | `[image: image.png]` | `[image: image.png]` |
| `![[audio.mp3]]` | `[media: audio.mp3]` | `[media: audio.mp3]` | `[media: audio.mp3]` | `[media: audio.mp3]` |
| `![[file.pdf]]` | `[attachment: file.pdf]` | `[attachment: file.pdf]` | `[attachment: file.pdf]` | `[attachment: file.pdf]` |
| `$$E = mc^2$$` | Protected code block | Protected code block | Protected code block | Protected code block |
| `$x_1 * y_1$` | Protected inline code | Protected inline code | Protected inline code | Protected inline code |
| Markdown Tables | Monospace code block (auto-aligned)| Monospace code block (auto-aligned)| Monospace code block (auto-aligned)| Native Teams table (`<table>`) |

### Microsoft Teams on mobile

The table above shows the Teams desktop app. The Teams mobile app ignores pasted HTML and reads only the rich text that the OS writes when you copy a selection on screen. On mobile, the plugin renders the converted note off-screen, selects it, and copies it, so the Teams mobile app gets rich text it can read. (Verified with the Teams iOS app.)

What the Teams mobile app keeps:

- **Bold**, *italic* (Latin letters only; Japanese and other CJK text has no italic), ~~strikethrough~~, underline, and links.

What it cannot keep, and what the plugin writes instead:

| Element | Teams mobile app result |
| :--- | :--- |
| Headings | Bold line (no larger text) |
| Horizontal rules | `──────────` line |
| Quotes and callouts | Lines starting with `│` |
| Lists | Text bullets (`•` `◦` `▸` `▹`) indented with full-width spaces. Numbers are written as text and follow the reading view (each list counts up from its first number). |
| Task lists | `☐` / `☑` |
| Tables | One line per row: `• Column: value / Column: value` |
| Highlights, inline code style | Plain text |

Known limitations:

- Real Teams lists and tables cannot be created from Obsidian. Teams keeps them only when copied from Teams itself, through a private clipboard format that Obsidian cannot write.
- Wrapped lines of a list item start at the left edge, because the Teams mobile app drops indentation styles.
- Copying only a selection may not work on iOS: the whole note is copied instead.

Apps that read only plain text get text without Markdown markers (`【Heading】`, `•` bullets, `☐`/`☑`, `title (url)`, one line per table row). The plain text and the rich text are copied together, and the paste target picks the one it supports.

---

## How to Use

### 1. Navigation Bar / Ribbon Icons
Click or tap the ribbon icon (left ribbon on desktop, navigation bar on mobile) to immediately convert and copy:
- By default, only the **Format Selection Menu** (`copy`) icon is enabled, allowing you to choose any format on tap.
- Individual direct copy buttons (Slack, Discord, WhatsApp, Microsoft Teams, Markdown) can be enabled or customized in Settings.

### 2. Mobile Keyboard Toolbar (iOS / Android)
Add Format Convert Copy commands to your Obsidian Mobile Toolbar under **Settings > Mobile > Manage toolbar options**:
- Each command has a distinct icon so they are easily recognizable above the keyboard.

### 3. File Explorer Menu (Long-Press / Right-Click)
In the file tree, right-click (desktop) or long-press (mobile) any Markdown note to copy its contents:
- By default, the **Format Selection Menu** is enabled in the file menu to choose any format.
- Individual direct copy items (Slack, Discord, WhatsApp, Microsoft Teams, Markdown) can be enabled in Settings.

### 4. Desktop Editor Context Menu (Right-Click)
Right-click inside the editor on desktop to convert and copy text:
- By default, the **Format Selection Menu** is enabled to choose any format from a popup menu.
- Individual direct format items (Slack, Discord, WhatsApp, Microsoft Teams, Markdown) can be enabled in Settings.

### 5. Command Palette & Hotkeys
Open the Command Palette (`Ctrl/Cmd + P`) and search for:
- `Format Convert Copy: Convert and copy for Slack` (Japanese: `Slack形式に変換してコピー`)
- `Format Convert Copy: Convert and copy for Discord` (Japanese: `Discord形式に変換してコピー`)
- `Format Convert Copy: Convert and copy for WhatsApp` (Japanese: `WhatsApp形式に変換してコピー`)
- `Format Convert Copy: Convert and copy for Microsoft Teams` (Japanese: `Microsoft Teams形式に変換してコピー`)
- `Format Convert Copy: Copy as raw Markdown` (Japanese: `Markdown形式でコピー`)
- `Format Convert Copy: Choose format and copy (Show menu)` (Japanese: `形式を選択してコピー`)

---

## Installation

### Via Obsidian Community Plugins
1. Open **Settings > Community plugins** in Obsidian.
2. Search for **Format Convert Copy**.
3. Click **Install**, then **Enable**.

### Via BRAT (Beta Testing)
1. Install the [Obsidian42 - BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Go to **Settings > BRAT > Add Beta plugin**.
3. Enter `shallow-products/obsidian-format-convert-copy`.
4. BRAT will automatically download the latest release and keep it updated.

### Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the [Latest Release](https://github.com/shallow-products/obsidian-format-convert-copy/releases).
2. Create a folder named `format-convert-copy` in your vault's plugin directory:
   `your-vault/.obsidian/plugins/format-convert-copy/`
3. Copy the downloaded files into that folder.
4. Reload Obsidian and enable **Format Convert Copy** under **Settings > Community plugins**.

---

## Technical Documentation & Testing

- 📖 [Slack Internal Clipboard Specification (`slack/texty`)](./docs/slack-clipboard-spec.md): Technical deep-dive into Slack's proprietary Quill Delta clipboard format, block attributes, list nesting constraints, and reverse-engineered architecture.
- 🧪 **Manual Verification Test Suites**:
  - [Slack Comprehensive Test Suite](./tests/manual/slack-comprehensive-test.md): Full test fixture for Slack native Quill Delta format (headings, 5-level nested lists, tables, callouts, code blocks, task lists).
  - [Discord Comprehensive Test Suite](./tests/manual/discord-comprehensive-test.md): Full test fixture for Discord Markdown (native headings `#..###`, underline `__text__`, spoiler `||spoiler||`, task strikethroughs).
  - [WhatsApp Comprehensive Test Suite](./tests/manual/whatsapp-comprehensive-test.md): Full test fixture for WhatsApp syntax (`*bold*`, `_italic_`, `~strike~`, heading bolding, auto-expanded links `title (url)`).
  - [Microsoft Teams Comprehensive Test Suite](./tests/manual/teams-comprehensive-test.md): Full test fixture for the Teams rich-text format (headings, nested lists, quotes, callouts, code blocks, real tables, highlights) and the Teams mobile app.

---

## Development

All build and test tasks are containerized via Docker to guarantee a clean, reproducible environment:

```bash
# Run unit tests (Vitest)
docker compose run --rm format-convert-copy npm test

# Build production bundle
docker compose run --rm format-convert-copy npm run build

# Watch mode
docker compose run --rm format-convert-copy npm run dev
```

---

## License

This project is licensed under the [MIT License](./LICENSE).
