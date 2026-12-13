# PinForge

**Bulk Pinterest pin tool that runs entirely in your browser.** Resize a whole batch of images to pin size, stamp your watermark, download everything as one ZIP, check your title & description CSV before upload — or fetch a public profile's pins into a CSV with analytics.

👉 **Use it live:** https://noctsaku.github.io/pinforge/

No uploads, no sign-up, no tracking. Your images never leave your device; the image and CSV tools work offline once loaded.

## Features

### 1 · Resize & watermark pins
- **Bulk:** drag & drop, click to choose, or paste images (JPG, PNG, WebP, GIF, AVIF).
- **Pin sizes:** Standard 1000 × 1500 (2:3), Idea Pin 1080 × 1920 (9:16), Square 1000 × 1000, Long 1000 × 2100, or a custom size.
- **Fit modes:** *Fill* (crop to size), *Pad* (whole image with coloured bars), or *Blur* (whole image over a blurred background).
- **Watermark:** your handle/text with position (6 spots), colour, opacity, size, and an optional dark pill behind the text so it stays readable on any image.
- **Output:** JPEG / PNG / WebP with quality control, custom filename suffix, automatic de-duplication of filenames.
- **Download** each pin individually, or the whole batch as a single `.zip` (the ZIP is built in-page — no libraries, no server).

### 2 · Title & description CSV checker
- Paste or load the CSV you plan to bulk-upload; column names are matched flexibly (`title`, `description`/`caption`, `link`/`url`, `board`, `image`).
- Checks Pinterest's limits — **titles ≤ 100 characters, descriptions ≤ 500** — plus missing fields, duplicate titles, invalid links, and empty rows.
- Warns about titles/descriptions that are too short to carry search keywords.
- Downloads: a **template CSV**, a **cleaned CSV** (trimmed, empties and duplicate titles removed), and a per-row **report CSV**.
- Handles real-world CSV properly: quoted fields, commas and newlines inside quotes, CRLF, and BOM.

### 3 · Fetch a profile's pins → CSV + analytics
- Enter any **public** Pinterest username or profile URL; PinForge fetches the profile page and its RSS feed through public CORS proxies (Pinterest blocks direct browser requests), then walks each board page it found (biggest first, up to 15 boards) to collect more pins, extracting pin titles, image links (upgraded to original size), pin links, and board names.
- **Analytics:** pins fetched, board count, pins per board, and how many pins are missing a title, description, or image link.
- **Export:** one CSV with `title,description,image_url,pin_url,board` columns.
- **Honest limits:** Pinterest only exposes part of a profile to logged-out visitors (first boards, roughly the first 25 pins of a board), and proxies can fail or rate-limit, so results can be partial. The **paste fallback** always works: paste a profile page source / RSS text and it is parsed locally, merging with anything already fetched.

## Run it locally

PinForge is a single self-contained `index.html` — no build step, no dependencies, no CDNs.

```bash
git clone https://github.com/noctsaku/pinforge.git
cd pinforge
# then just open index.html in any modern browser, or serve it:
npx serve .
```

## Tests

The pure logic (CSV parsing/validation, crop/fit geometry, filename handling, CRC32, ZIP writing) lives in a marked core section of `index.html` and is tested with Node's built-in test runner:

```bash
node --test
```

22 tests, zero dependencies. The generated ZIP is additionally verified against Python's `zipfile` during development.

## Privacy

Image processing (Canvas API), ZIP assembly, and CSV checking happen locally in the page. Profile fetching reads only public Pinterest data, via public CORS proxies; nothing is sent anywhere else.

## License

[MIT](LICENSE) — made by [Sakura (@noctsaku)](https://github.com/noctsaku).
