# X Carousel Copier

A Brave / Chrome (Manifest V3) extension for one-click copying of X (Twitter) carousel and multi-image posts so you can paste (`Ctrl+V` / `Cmd+V`) them directly into Google Docs, Word, Notion, Notes, Email, Slack, or Figma.

## Features
- **Inline `Copy` button on X posts** — Automatically steps through carousel slides, fetches full-resolution (`name=orig`) images, and copies them to your clipboard as rich HTML (`text/html`) + plain URLs (`text/plain`).
- **Toolbar Popup** — Scan the current X tab, select specific slides, and choose:
  - **Copy for Paste** — Pastes all selected images directly into rich-text apps (Google Docs, Word, Notion, Notes, Email).
  - **Copy PNG** — Stitches all selected slides vertically into a single `image/png` for image-only apps (Slack, Discord, Figma, WhatsApp).
  - **URLs** — Copies full-resolution image links.

## Install in Brave
1. Download or clone this repository (`git clone https://github.com/aihullbridge/x-carousel-save.git`).
2. Open `brave://extensions` in Brave.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `x-carousel-save` folder.
5. Refresh any open X tab.
