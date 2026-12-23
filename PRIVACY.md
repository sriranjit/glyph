# Privacy Policy for GlyphBook

**Effective Date:** December 23, 2026  
**Publisher:** Sri Ranjit M  
**Contact:** sriranjitmohan26@gmail.com  
**Project Website:** https://github.com/sriranjit/glyph

## 1. Overview

GlyphBook is a local, offline-first desktop and mobile workspace for plain text, code, Markdown, HTML, Excel/CSV spreadsheets, vector drawings, rich text notes, to-do trackers, and sticky notes. Your privacy is fundamental to GlyphBook's design.

## 2. Information We Do Not Collect

GlyphBook does **not**:
- Require account registration, login, or sign-in.
- Collect personal identification information (such as your name, email address, phone number, or location).
- Collect analytics, telemetry, crash reports, usage tracking, or advertising identifiers.
- Display advertisements or share data with third-party data brokers.

## 3. Local Storage & Encryption

- All documents, open tabs, sticky notes, spreadsheets, drawings, and preferences are stored **locally on your device**.
- When you use GlyphBook's **Password / PIN File Encryption** feature, files are encrypted locally on your device using **AES-256-GCM** with **PBKDF2-SHA256** key derivation. Passwords and PINs are never stored on disk or transmitted over the network.
- Encrypted or password-protected files are strictly local and **cannot** be synced online.

## 4. Optional Network Features

All network features in GlyphBook are **100% optional** and only activate when you explicitly use them:

- **Optional Live Sync:** If you choose to share a non-encrypted note, Markdown file, drawing, or to-do tracker using a random Share Code / QR Code, the shared document content is synchronized in real time via Firebase Realtime Database (using the default relay or your own custom Firebase URL configured in Settings) solely to sync between your paired devices. No personal account or identity information is attached to share codes.
- **Optional AI Assistant (Bring Your Own Key):** If you configure your own API key (e.g., Gemini, OpenAI, or a local Ollama server) in Settings and explicitly invoke an AI action, the selected text is sent directly from your device to the provider you chose under that provider's own privacy policy. Your API key is stored only locally on your device.
- **Update Checks:** Desktop builds outside app stores may check GitHub Releases for newer versions. Microsoft Store installations receive updates exclusively through the Microsoft Store.

## 5. Children's Privacy

GlyphBook does not knowingly collect personal information from anyone, including children under 13.

## 6. Changes to This Policy

If this Privacy Policy is updated in the future, the updated version will be published at this URL with a revised effective date.

## 7. Contact

If you have any questions about this Privacy Policy, please contact **Sri Ranjit M** at **sriranjitmohan26@gmail.com** or open an issue at https://github.com/sriranjit/glyph/issues.
