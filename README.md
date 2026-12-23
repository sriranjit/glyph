# GlyphBook

A fast, crash-proof cross-platform workspace for **Plain Text, Rich Text, Markdown, Code, Excel, Draw & Charts, Email Viewers, Encrypted Vault Files, Sticky Notes, Calendar Reminders & Real-Time Live Sync**.

## Install

### Ubuntu / Linux — Snap Store
```bash
sudo snap install glyphbook
```

### Ubuntu / Debian — Signed APT Repository (Auto-Updates via `sudo apt upgrade`)
```bash
curl -fsSL https://sriranjit.github.io/glyph/install.sh | sudo bash
```

### Windows 10 / 11 — WinGet or PowerShell
```powershell
winget install SriRanjit.GlyphBook
```
Or portable PowerShell installer (registers `glyphbook` & `glyphbook-update` CLI commands):
```powershell
irm https://raw.githubusercontent.com/sriranjit/glyph/main/scripts/install-windows.ps1 | iex
```

### Direct Downloads
Grab `.deb`, `.snap`, `.AppImage`, Windows Setup/Portable `.exe`, and Android `.apk` from [GitHub Releases](https://github.com/sriranjit/glyph/releases/latest) or the [GlyphBook Download Portal](https://sriranjit.github.io/glyph).

## Highlights
- **Crash- & Shutdown-Proof Persistence**: Atomic session + draft persistence (`fsync` + `.bak` recovery) so nothing is lost across restarts.
- **Plain Text, Rich Text & Markdown Studio**: Live Source/Split/Preview, Mermaid diagrams with scroll-zoom modal, tables, custom shortcuts, HTML Preview, and HTML/PDF export.
- **Google Sheets-Style Excel Viewer & Editor**: Fast `.xlsx`/`.csv` editing, freeze rows/columns, column/row selection, filters, fills, borders, word wrap, and color-coded Status dropdown pills.
- **Draw & Charts Studio (`.gdraw`)**: Pure-vector sketching, shapes, text, and interactive Bar/H-Bar/Line/Area/Pie/Donut charts — synced live between Desktop & Android.
- **File Security (`.gsec`)**: AES-256-GCM password/PIN encryption with customizable auto-lock timer.
- **Email Viewers & Productivity**: Native `.eml` and `winmail.dat` viewers, Always-on-Top Floating Sticky Notes, Calendar/Event Reminders, Diff Checker, SQL INSERT column↔value highlighter, and Free Gemini AI Refine/Summary.

## Local Development & Packaging
```bash
npm install
npm start
npm run dist:linux    # -> dist/glyphbook_*.deb & dist/GlyphBook-*.AppImage
npm run dist:win      # -> dist/GlyphBook-Setup-*.exe & dist/GlyphBook-Portable-*.exe
```
