// The `sheet-fingerprint` an article records when its review page is rendered (feature 080, 第 3.4 節 time A).
//
// Value in index.md frontmatter:
//   T1 / T2 row:  64 lowercase hex characters (fingerprintPublishedRow of that sheet row)
//   tldr:         `order=fingerprint` pairs for every site_tldr row, comma separated, e.g. `0=…,1=…,2=…,3=…`
// The review page prints the first 8 characters (版本短碼) in its 「給編輯」 block, so the page bytes,
// and therefore `review-rev`, change whenever the fingerprint changes.
// Written by render-t1.mjs / render-t2.mjs only. Never fill it in by hand: a value added later
// would claim "the sheet held this when the page was made" without evidence.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fingerprintShortCode } from '../content-fingerprint.mjs';

const HEX64 = /^[0-9a-f]{64}$/;
export const FRONTMATTER_KEY = 'sheet-fingerprint';

/** entries: [[key, fingerprint]]; key is null for a single row (T1/T2), the order for tldr. */
export function formatSheetFingerprint(entries) {
  if (entries.length === 1 && entries[0][0] === null) return entries[0][1];
  return [...entries]
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([key, fp]) => `${key}=${fp}`)
    .join(',');
}

/** Inverse of formatSheetFingerprint. Returns null when the value is malformed (never guess). */
export function parseSheetFingerprint(value) {
  const text = String(value ?? '').trim();
  if (text === '') return null;
  if (HEX64.test(text)) return [[null, text]];
  const entries = [];
  for (const part of text.split(',')) {
    const m = part.trim().match(/^(\d+)=([0-9a-f]{64})$/);
    if (!m || entries.some(([key]) => key === m[1])) return null;
    entries.push([m[1], m[2]]);
  }
  return entries;
}

/** The 「給編輯」 line. `failure` explains why there is no fingerprint (the page can then not be written back). */
export function shortCodeLine(entries, failure) {
  if (!entries) return `版本短碼：無法計算（${failure}）。這一版不能寫回試算表。`;
  const codes = entries[0][0] === null
    ? `\`${fingerprintShortCode(entries[0][1])}\``
    : entries.map(([key, fp]) => `order ${key} \`${fingerprintShortCode(fp)}\``).join('、');
  return `版本短碼 ${codes}：試算表該列內容指紋的前 8 字元。寫回試算表時比對。`;
}

/** Short codes printed on a review page: [[key, code]] (key null for a single row), or null when absent. */
export function pageShortCodes(pageText) {
  const line = String(pageText).split('\n').find((l) => l.startsWith('> 版本短碼'));
  if (!line) return null;
  const codes = [...line.matchAll(/(?:order (\d+) )?`([0-9a-f]{8})`/g)].map((m) => [m[1] ?? null, m[2]]);
  return codes.length ? codes : null;
}

/** Flat `key: value` frontmatter (the article template). Quoted values are JSON strings. */
export function readFrontmatter(text) {
  const m = String(text).match(/^---\n([\s\S]*?)\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':');
    if (i < 0 || line.startsWith(' ')) continue;
    let v = line.slice(i + 1).trim();
    if (v.startsWith('"')) {
      try { v = JSON.parse(v); } catch { /* keep raw */ }
    }
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}

/**
 * Set (or with value null, remove) `sheet-fingerprint` in an index.md frontmatter.
 * A new key goes right after `sheet:`, or before the closing `---` when there is no `sheet:` line.
 * Returns false when the file has no frontmatter (nothing written).
 */
export function writeSheetFingerprint(indexPath, value) {
  const text = readFileSync(indexPath, 'utf8');
  const m = text.match(/^---\n([\s\S]*?)\n---/);
  if (!m) return false;
  let lines = m[1].split('\n').filter((l) => !l.startsWith(`${FRONTMATTER_KEY}:`));
  if (value !== null) {
    const at = lines.findIndex((l) => l.startsWith('sheet:'));
    const line = `${FRONTMATTER_KEY}: ${value}`;
    lines = at >= 0 ? [...lines.slice(0, at + 1), line, ...lines.slice(at + 1)] : [...lines, line];
  }
  writeFileSync(indexPath, `---\n${lines.join('\n')}\n---${text.slice(m[0].length)}`);
  return true;
}

/** render-t1 / render-t2: record the fingerprint next to the page, or say why it was not recorded. */
export function recordForPage(indexPath, entries, log = (msg) => process.stderr.write(`${msg}\n`)) {
  const value = entries ? formatSheetFingerprint(entries) : null;
  if (!indexPath) {
    log(value ? `${FRONTMATTER_KEY}: ${value}（沒有輸出檔，未寫入 index.md）` : `${FRONTMATTER_KEY}: 無法計算`);
    return;
  }
  if (!existsSync(indexPath)) {
    log(`${indexPath} 不存在，未記錄 ${FRONTMATTER_KEY}。建立 index.md 後重新產生本頁。`);
    return;
  }
  if (!writeSheetFingerprint(indexPath, value)) log(`${indexPath} 沒有 frontmatter，未記錄 ${FRONTMATTER_KEY}。`);
}
