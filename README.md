# Glyph

A modern desktop text, Markdown, rich-text, and code editor built with Electron.

## Highlights
- **Crash- & Shutdown-Proof Persistence**: Every open tab, unsaved draft, cursor/scroll position, theme, custom shortcut, and setting is atomically persisted to disk (`fsync` + atomic rename + `.bak` recovery + OS shutdown listener) so content survives closing the app or sudden system shutdown—just like Notepad, without size limits.
- **Plain Text Default + Rich Text Mode**: New tabs start clean and fast in **Plain Text** (top of the language menu), with one-click switching to **Rich Text** for direct **Bold**, *Italic*, Underline, Strikethrough, Headings, Text & Highlight color swatches, Bulleted/Numbered/Checklists, Blockquotes, and theme-safe smart paste.
- **Markdown Studio**: Live **Source**, resizable **Split**, and **Preview** modes, synchronized scrolling, GFM tables, GitHub-style alerts, clickable task-list checkboxes, syntax-highlighted copyable code blocks, live Document Outline, and **Export to HTML / PDF**.
- **Syntax Highlighting & Custom Syntax Colors**: Viewport-virtualized tokenization for **SQL**, **Java**, **Terminal / Shell**, **Markdown**, **JSON**, **JS/TS**, **Python**, **HTML/XML**, **CSS**, and **YAML**—with 6 curated light/dark palettes plus live per-token color customization.
- **Power Features**: Floating **Find & Replace** (Match Case, Whole Word, Regex, live highlights in both Code and Rich Text), **Customizable Keyboard Shortcuts (`F1`)**, **Command Palette (`Ctrl+K`)**, **Light & Dark Modes**, Line Numbers, Word Wrap (`Alt+Z`), Format JSON / SQL / HTML, Sort / Dedup / Case transforms, Go to Line (`Ctrl+G`), Zoom, and Focus / Zen Mode (`F11`).

## Run
```bash
npm install
npm start
```

## Build
```bash
npm run dist:linux   # -> dist/*.AppImage and dist/*.deb
npm run dist:win     # run on Windows -> dist/*.exe
```
