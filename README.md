# Browser Privacy Audit

A free, client-side tool that shows you what websites can see about your browser — and what to do about it. Everything is computed on your device. No data leaves the page, and no request is made to any server.

## What it does

Click "Run the audit" and it checks ten things your browser already tells every website:

- Browser and operating system (from the User-Agent)
- Screen size, colour depth and pixel ratio
- Timezone and language
- Whether cookies are enabled
- Do Not Track setting
- Local and session storage availability
- Canvas fingerprint (drawn locally, hashed with SHA-256 — only the first 12 characters are shown)
- WebGL renderer (your graphics chip)
- Hardware details (processor cores, device memory, when reported)
- Touch support

Each check shows its real value, what it reveals, a plain-English explanation, a risk level and a fix. You get a privacy score out of 100 with a breakdown, plus copy-as-text and download-as-JSON export.

## What it deliberately does not do

- It does not fetch your IP address or location — that needs an external request, and this tool makes none.
- It does not claim to detect tracking, and it does not identify you. A fingerprint can recognise a device; it does not prove who is using it.

## Run it

```bash
npm install
npm test     # unit tests
npm run build
```

To verify in a real browser: `node screenshot.cjs` (serves `dist/`, drives Chromium, runs 28 checks, saves `screenshot-desktop.png` and `screenshot-mobile.png`).

## Stack

React + Vite. 100% client-side, no external requests, no paid APIs, no ML models.
