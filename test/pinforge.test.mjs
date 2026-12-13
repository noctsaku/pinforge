import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const html = readFileSync(join(here, "..", "index.html"), "utf8");
const coreSrc = html.split("// === PINFORGE CORE START ===")[1].split("// === PINFORGE CORE END ===")[0];
const C = new Function(coreSrc + "\nreturn PinForgeCore;")();

test("index.html is self-contained: no external resources", () => {
  assert.ok(!/(src|href)\s*=\s*"https?:\/\/(?!github\.com\/noctsaku)/i.test(html), "no CDN or external assets");
  assert.ok(!/<link\b/i.test(html));
});

test("parseCSV handles quotes, commas, CRLF and BOM", () => {
  const rows = C.parseCSV("\uFEFFtitle,description\r\n\"Hello, world\",\"She said \"\"hi\"\"\"\r\nPlain,Simple\n");
  assert.deepEqual(rows, [
    ["title", "description"],
    ["Hello, world", 'She said "hi"'],
    ["Plain", "Simple"]
  ]);
});

test("parseCSV keeps newlines inside quoted fields", () => {
  assert.deepEqual(C.parseCSV('a,b\n"line1\nline2",x'), [["a", "b"], ["line1\nline2", "x"]]);
});

test("toCSV round-trips through parseCSV", () => {
  const rows = [["title", "description"], ['A, B', 'Quote "inside"'], ["multi\nline", ""]];
  assert.deepEqual(C.parseCSV(C.toCSV(rows)), rows);
});

test("validateRows flags over-limit, missing, duplicate and bad links", () => {
  const longTitle = "x".repeat(101);
  const rows = [
    ["title", "description", "link", "board"],
    ["A perfectly good pin title here", "A".repeat(120), "https://example.com/a", "Board"],
    [longTitle, "B".repeat(120), "https://example.com/b", "Board"],
    ["A perfectly good pin title here", "C".repeat(120), "https://example.com/c", "Board"],
    ["", "", "not-a-url", "Board"],
    ["", "", "", ""]
  ];
  const { results, error } = C.validateRows(rows);
  assert.equal(error, null);
  assert.equal(results[0].level, "ok");
  assert.equal(results[1].level, "bad");
  assert.match(results[1].issues.join(), /Title is 101 chars/);
  assert.match(results[2].issues.join(), /Duplicate title \(first on row 2\)/);
  assert.match(results[3].issues.join(), /Missing title/);
  assert.match(results[3].issues.join(), /not a valid/);
  assert.match(results[4].issues.join(), /Empty row/);
});

test("validateRows accepts header aliases and rejects headerless CSV", () => {
  const ok = C.validateRows([["Pin Title", "Caption", "URL"], ["A decent length title", "D".repeat(80), "https://example.com"]]);
  assert.equal(ok.error, null);
  assert.equal(ok.results[0].level, "ok");
  const bad = C.validateRows([["foo", "bar"], ["1", "2"]]);
  assert.match(bad.error, /No title or description column/);
  assert.match(C.validateRows([]).error, /empty/);
});

test("description over 500 chars is flagged", () => {
  const { results } = C.validateRows([["title", "description"], ["A decent length title", "E".repeat(501)]]);
  assert.equal(results[0].level, "bad");
  assert.match(results[0].issues.join(), /Description is 501 chars/);
});

test("cleanRows trims, drops empties and dedupes titles", () => {
  const rows = [
    [" title ", "description"],
    ["  Hello Pin  ", "  desc  "],
    ["", ""],
    ["hello pin", "duplicate"],
    ["Another Pin", "desc"]
  ];
  assert.deepEqual(C.cleanRows(rows), [
    ["title", "description"],
    ["Hello Pin", "desc"],
    ["Another Pin", "desc"]
  ]);
  assert.equal(C.cleanRows(rows, { dedupe: false }).length, 4);
});

test("cropRect and fitRect produce correct geometry", () => {
  // Wide source into 2:3 pin: crop width, full height kept.
  const crop = C.cropRect(2000, 1000, 1000, 1500);
  assert.ok(Math.abs(crop.h - 1000) < 0.001);
  assert.ok(Math.abs(crop.w - 666.667) < 0.01);
  assert.ok(Math.abs(crop.x - 666.667) < 0.01);
  // Tall source into square: full width, centred vertical crop.
  const crop2 = C.cropRect(1000, 2000, 1000, 1000);
  assert.deepEqual([crop2.x, crop2.y, crop2.w, crop2.h], [0, 500, 1000, 1000]);
  const fit = C.fitRect(2000, 1000, 1000, 1500);
  assert.deepEqual(fit, { x: 0, y: 500, w: 1000, h: 500 });
});

test("sanitizeFilename and uniqueName", () => {
  assert.equal(C.sanitizeFilename("My Photo (final)!.JPG"), "My-Photo-final");
  assert.equal(C.sanitizeFilename("???"), "pin");
  assert.equal(C.sanitizeFilename(""), "pin");
  const taken = new Set();
  assert.equal(C.uniqueName("a-pin.jpg", taken), "a-pin.jpg");
  assert.equal(C.uniqueName("a-pin.jpg", taken), "a-pin-2.jpg");
  assert.equal(C.uniqueName("a-pin.jpg", taken), "a-pin-3.jpg");
});

test("crc32 matches known values", () => {
  assert.equal(C.crc32(new TextEncoder().encode("123456789")), 0xCBF43926);
  assert.equal(C.crc32(new Uint8Array(0)), 0);
});

test("createZip produces a structurally valid stored ZIP", () => {
  const enc = new TextEncoder();
  const zip = C.createZip([
    { name: "one-pin.jpg", data: enc.encode("fake-jpeg-bytes") },
    { name: "two-pin.jpg", data: enc.encode("more-bytes-here!") }
  ]);
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  assert.equal(view.getUint32(0, true), 0x04034b50); // local header
  // End of central directory is the last 22 bytes.
  const eocd = zip.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50);
  assert.equal(view.getUint16(eocd + 10, true), 2); // entry count
  const centralOffset = view.getUint32(eocd + 16, true);
  assert.equal(view.getUint32(centralOffset, true), 0x02014b50); // central header
  const text = new TextDecoder().decode(zip);
  assert.ok(text.includes("one-pin.jpg") && text.includes("two-pin.jpg"));
  assert.ok(text.includes("fake-jpeg-bytes"));
});

test("formatBytes", () => {
  assert.equal(C.formatBytes(512), "512 B");
  assert.equal(C.formatBytes(2048), "2.0 KB");
  assert.equal(C.formatBytes(3 * 1024 * 1024), "3.00 MB");
  assert.equal(C.formatBytes(NaN), "—");
});

test("isValidHttpUrl", () => {
  assert.ok(C.isValidHttpUrl("https://example.com/x"));
  assert.ok(C.isValidHttpUrl(" http://example.com "));
  assert.ok(!C.isValidHttpUrl("example.com"));
  assert.ok(!C.isValidHttpUrl("javascript:alert(1)"));
  assert.ok(!C.isValidHttpUrl(""));
});

test("parseProfileInput accepts username, @handle and URLs", () => {
  assert.equal(C.parseProfileInput("Noctzoro").username, "Noctzoro");
  assert.equal(C.parseProfileInput("@noctzoro").profileUrl, "https://www.pinterest.com/noctzoro/");
  assert.equal(C.parseProfileInput("https://www.pinterest.com/Noctzoro/").rssUrl, "https://www.pinterest.com/Noctzoro/feed.rss");
  assert.equal(C.parseProfileInput("https://in.pinterest.com/Noctzoro/boa-hancock/").username, "Noctzoro");
  assert.equal(C.parseProfileInput(""), null);
  assert.equal(C.parseProfileInput("https://www.pinterest.com/pin/1234567890123/"), null);
  assert.equal(C.parseProfileInput("not a user!"), null);
});

test("proxyUrls builds CORS proxy chain", () => {
  const urls = C.proxyUrls("https://www.pinterest.com/Noctzoro/");
  assert.equal(urls.length, 3);
  assert.ok(urls.every(u => u.includes(encodeURIComponent("https://www.pinterest.com/Noctzoro/"))));
});

test("extractProfileData parses embedded JSON pins and boards", () => {
  const data = { resources: { x: { data: [
    { id: "997758492469879341", grid_title: "Purple Dress &amp; Boa", closeup_unified_description: "A pin", images: { "236x": { url: "https://i.pinimg.com/236x/aa/bb.jpg", width: 236, height: 300 }, orig: { url: "https://i.pinimg.com/originals/aa/bb.jpg", width: 1000, height: 1500 } }, board: { name: "Boa Hancock" } },
    { name: "Boa Hancock", pin_count: 12, url: "/noctzoro/boa-hancock/" },
    { name: "IRL mommies", pin_count: 271, url: "/noctzoro/irl-mommies/" }
  ] } } };
  const html = `<html><script id="__PWS_INITIAL_PROPS__" type="application/json">${JSON.stringify(data)}</script></html>`;
  const { pins, boards } = C.extractProfileData(html);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].title, "Purple Dress & Boa");
  assert.equal(pins[0].image, "https://i.pinimg.com/originals/aa/bb.jpg");
  assert.equal(pins[0].link, "https://www.pinterest.com/pin/997758492469879341/");
  assert.equal(pins[0].board, "Boa Hancock");
  assert.equal(boards.length, 2);
  assert.equal(boards[0].name, "IRL mommies");
});

test("extractProfileData parses RSS and dedupes/merges", () => {
  const rss = `<rss><channel><item><title> </title><link>https://www.pinterest.com/pin/997758492469893074/</link><description>&lt;a href="x"&gt;&lt;img src="https://i.pinimg.com/236x/2c/58/40.jpg"&gt;&lt;/a&gt;</description></item></channel></rss>`;
  const { pins } = C.extractProfileData(rss);
  assert.equal(pins.length, 1);
  assert.equal(pins[0].image, "https://i.pinimg.com/originals/2c/58/40.jpg");
  const merged = C.dedupePins([{ id: "1", title: "", description: "", image: "", link: "l", board: "" }, { id: "1", title: "T", description: "", image: "i", link: "l", board: "B" }]);
  assert.deepEqual(merged, [{ id: "1", title: "T", description: "", image: "i", link: "l", board: "B" }]);
});

test("profileAnalytics and pinsToCsvRows", () => {
  const pins = [
    { id: "1", title: "A", description: "d", image: "i", link: "l1", board: "B1" },
    { id: "2", title: "", description: "", image: "", link: "l2", board: "" }
  ];
  const boards = [{ name: "B1", pinCount: 10, url: "u" }, { name: "B2", pinCount: 5, url: "u2" }];
  const a = C.profileAnalytics(pins, boards);
  assert.equal(a.totalPins, 2); assert.equal(a.totalBoards, 2);
  assert.equal(a.boardPinSum, 15); assert.equal(a.missingTitle, 1);
  assert.equal(a.missingDescription, 1); assert.equal(a.withImage, 1);
  assert.equal(a.pinsPerBoard.B1, 10);
  const rows = C.pinsToCsvRows(pins);
  assert.deepEqual(rows[0], ["title", "description", "image_url", "pin_url", "board"]);
  assert.deepEqual(C.parseCSV(C.toCSV(rows)), rows);
});

test("extractProfileData falls back to pin links in raw text", () => {
  const { pins } = C.extractProfileData("see https://www.pinterest.com/pin/997758492469879341/ and again /pin/997758492469879341/");
  assert.equal(pins.length, 1);
  assert.equal(C.extractProfileData("nothing here").pins.length, 0);
});

test("tagPinsWithBoard fills missing board names only", () => {
  const pins = [
    { id: "1", title: "A", board: "" },
    { id: "2", title: "B", board: "Other" }
  ];
  const tagged = C.tagPinsWithBoard(pins, "IRL mommies");
  assert.equal(tagged[0].board, "IRL mommies");
  assert.equal(tagged[1].board, "Other");
  assert.equal(pins[0].board, ""); // originals untouched
});

test("boardFetchPlan picks biggest unfinished boards, capped", () => {
  const boards = [
    { name: "Small", pinCount: 3, url: "https://www.pinterest.com/u/small/" },
    { name: "Big", pinCount: 271, url: "https://www.pinterest.com/u/big/" },
    { name: "Done", pinCount: 2, url: "https://www.pinterest.com/u/done/" },
    { name: "NoUrl", pinCount: 99, url: "" }
  ];
  const fetched = [
    { id: "1", board: "Done" }, { id: "2", board: "Done" },
    { id: "3", board: "Big" }
  ];
  const plan = C.boardFetchPlan(boards, fetched, 15);
  assert.deepEqual(plan.map(b => b.name), ["Big", "Small"]);
  assert.equal(C.boardFetchPlan(boards, fetched, 1).length, 1);
  assert.deepEqual(C.boardFetchPlan([], [], 15), []);
});
