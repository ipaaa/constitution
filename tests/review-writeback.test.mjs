// feature 080 的驗收測試：Review 核可寫回試算表。
//
// ⚠ 本檔所有 Review 留言、決定、連結、試算表內容都是「合成」資料，非 probe 證據（AGENTS.md 第 1 條）。
//   合成資料只證明程式在這些輸入下的行為，不證明 subspace-relay-client 真實輸出的欄位結構。
//   真實結構由 080 第一節 P-1 以真實留言唯讀查證（AC-12），本檔不能代替。
// 老師代稱一律用「老師甲」這類代號；Review 顯示名稱用「老師A」；不寫真實人名、帳號或連結。
//
// 結構：同一份假試算表同時供應 Node（轉成 CSV）與 Apps Script（vm 執行 approval-workflow.gs），
// 審閱頁由真正的 render-t1.mjs／render-t2.mjs 對本機 HTTP 夾具產生。
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import test, { before, after } from 'node:test';
import vm from 'node:vm';
import { fingerprintPublishedRow, fingerprintShortCode, PUBLISHED_FIELDS, SHEET_KEYS } from '../scripts/content-fingerprint.mjs';
import { buildTrack1, buildTrack2, parseCSVRows, buildColumnMap, toRecords, COLUMNS_BY_GROUP, TRACK_1 } from '../scripts/sync-content.mjs';
import { summarizeSignoffs } from '../scripts/teacher-signoff.mjs';
import {
  applyPlan, buildPlan, collectAnnotations, defaultDeps, isReviewSignoffRef, main, pageSections, parseConsent,
  planIdOf, PLAN_FILE, sectionSignoffs, undoBatch,
} from '../scripts/content-review/writeback.mjs';
import { parseSheetFingerprint, readFrontmatter } from '../scripts/content-review/sheet-fingerprint.mjs';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve('.');
const T1F = PUBLISHED_FIELDS[SHEET_KEYS.TRACK_1];
const T2F = PUBLISHED_FIELDS[SHEET_KEYS.TRACK_2];
const TLDRF = ['order', 'label', 'text', 'link'];
const APPROVAL = ['status（權限保護）', 'review_decision', 'review_fingerprint', 'approved_by', 'approved_at', 'approved_fingerprint', 'current_fingerprint'];
const T1_HEADERS = [
  'id(給系統看的編號)', 'category', 'year', 'ruling_id', 'ruling', 'content（現有為AI生成）', 'handwriting（現有為AI生成）',
  'title（現有為AI生成）', 'image_url（現有為AI生成）', 'chapter', ...APPROVAL,
  'signoff_by（簽核老師）', 'signoff_ref（留言連結）', 'signoff_fingerprint（簽核版本）', 'reject_reason',
];
const T2_HEADERS = [
  'id', 'category', 'title', 'author', 'year', 'link', 'abstract', 'owl_comment', 'owl_depth_comment', 'views', 'vibe',
  'sticky', 'full_content', 'case_ref', 'stance', ...APPROVAL, 'reject_reason',
];
const TLDR_HEADERS = ['order', 'label', 'text', 'link', ...APPROVAL, 'reject_reason'];
const LOG_FIELDS = [
  'batch_id', 'written_at', 'sheet', 'row_key', 'sheet_row', 'fingerprint', 'briefing', 'version', 'rev',
  'decision_at', 'field', 'old_value', 'new_value', 'undone_at',
];
// 合成連結。拼接產生，讓 `git grep "review.spacedock.md/r/"` 在 repo 內維持空白（AC-7）。
const SYN_URL = ['https://review.spacedock.md', 'r', 'SYNTHETIC-not-a-real-link'].join('/');
const BRIEFINGS = { h901: 'briefing:' + 'a1'.repeat(16), d901: 'briefing:' + 'b2'.repeat(16), tldr: 'briefing:' + 'c3'.repeat(16) };
const ann = (n) => `annotation:${String(n).padStart(32, '0')}`;
const fieldOf = (header) => header.split(/[（(\s]/)[0].trim();

let base = '';
let server;
const served = {};
let templateDir = '';

function initialTables() {
  return {
    'Track 1_history': {
      headers: T1_HEADERS,
      rows: [
        { id: 'h900', category: '權力分立', year: '1989', ruling_id: '釋字第 900 號', ruling: '合成紅線句甲', content: '合成原則內文甲', handwriting: '合成手寫句甲', title: '合成大標題甲', image_url: `${base}/img.jpg`, chapter: '' },
        { id: 'h901', category: '權力分立', year: '1990', ruling_id: '釋字第 901 號', ruling: '合成紅線句', content: '合成原則內文', handwriting: '合成手寫句', title: '合成大標題', image_url: `${base}/img.jpg`, chapter: '合成章節' },
      ],
    },
    'Track 2_discussion': {
      headers: T2_HEADERS,
      rows: [
        { id: 'd900', category: 'Scholar Articles', title: '合成文章甲', author: '合成作者甲', year: '2024', link: `${base}/d900`, abstract: '合成重點甲', owl_comment: '合成短評甲', vibe: '📖 深度解析', sticky: 'FALSE' },
        { id: 'd901', category: 'Scholar Articles', title: '合成文章', author: '合成作者', year: '2025', link: `${base}/d901`, abstract: '合成重點', owl_comment: '合成短評', vibe: '📖 深度解析', sticky: 'FALSE' },
      ],
    },
    site_tldr: {
      headers: TLDR_HEADERS,
      rows: [
        { order: '0', label: '', text: '合成一分鐘標題', link: `${base}/tldr` },
        { order: '1', label: '合成要點一', text: '合成說明一' },
        { order: '2', label: '合成要點二', text: '合成說明二' },
        { order: '3', label: '合成要點三', text: '合成說明三' },
      ],
    },
    審核寫回紀錄: { headers: LOG_FIELDS, rows: [] },
  };
}

// ---------------------------------------------------------------------------
// 假試算表：current_fingerprint 與 status 依公式即時計算，與正式表的公式欄相同
// ---------------------------------------------------------------------------

function createSheet(context, name, sourceHeaders, rows) {
  const headers = sourceHeaders.slice(); // 測試會改標題；不可改到共用常數
  const grid = [headers.slice(), ...rows.map((row) => headers.map((h) => row[fieldOf(h)] ?? ''))];
  const col = (field) => headers.findIndex((h) => fieldOf(h) === field);
  const published = { 'Track 1_history': T1F, 'Track 2_discussion': T2F, site_tldr: TLDRF }[name];
  const sheet = { grid, headers, brokenStatus: false };
  const display = (r, c) => {
    if (r >= grid.length || c >= headers.length) return '';
    const field = fieldOf(headers[c]);
    const row = grid[r];
    if (r > 0 && published && field === 'current_fingerprint') {
      const values = published.map((f) => row[col(f)] ?? '');
      if (name !== 'Track 2_discussion') return context.CONTENT_FINGERPRINT(name, ...values);
      let sequence = 0;
      for (let k = 1; k <= r; k++) if (published.some((f) => String(grid[k][col(f)] ?? '').trim() !== '')) sequence++;
      return context.CONTENT_FINGERPRINT(name, ...values, sequence, ...['case_ref', 'stance'].map((f) => (col(f) >= 0 ? row[col(f)] : '')));
    }
    if (r > 0 && published && field === 'status') {
      if (sheet.brokenStatus) return 'Needs review';
      return context.APPROVAL_STATUS(display(r, col('current_fingerprint')),
        ...['review_decision', 'review_fingerprint', 'approved_by', 'approved_at', 'approved_fingerprint'].map((f) => row[col(f)]));
    }
    return String(row[c] ?? '');
  };
  const ensure = (rows) => { while (grid.length < rows) grid.push(headers.map(() => '')); };
  Object.assign(sheet, {
    getName: () => name,
    getLastColumn: () => headers.length,
    getLastRow: () => grid.length,
    getRange(row, column, numRows = 1, numColumns = 1) {
      return {
        getValue: () => grid[row - 1]?.[column - 1] ?? '',
        getDisplayValue: () => display(row - 1, column - 1),
        setValue: (value) => { ensure(row); grid[row - 1][column - 1] = value; },
        getDisplayValues: () => Array.from({ length: numRows }, (_, i) => Array.from({ length: numColumns }, (_, j) => display(row - 1 + i, column - 1 + j))),
        setValues: (values) => { ensure(row + numRows - 1); values.forEach((line, i) => line.forEach((v, j) => { grid[row - 1 + i][column - 1 + j] = v; })); },
        setNumberFormat: () => {},
      };
    },
    value: (row, field) => grid[row - 1][col(field)],
    set: (row, field, value) => { grid[row - 1][col(field)] = value; },
    rowOf: (key, keyField = 'id') => grid.findIndex((line, i) => i > 0 && line[col(keyField)] === key) + 1,
    displayOf: (row, field) => display(row - 1, col(field)),
    toCsv: () => grid.map((_, r) => headers.map((h, c) => (r === 0 ? h : display(r, c)))
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n'),
  });
  return sheet;
}

function loadAppsScript({ labels = '老師甲\n老師乙', tables = initialTables() } = {}) {
  const state = { onFlush: null, lockFails: false };
  const context = {
    Utilities: {
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (_a, payload) => [...createHash('sha256').update(payload, 'utf8').digest()].map((b) => (b > 127 ? b - 256 : b)),
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => state.spreadsheet,
      getActiveSheet: () => state.spreadsheet.getSheetByName('Track 1_history'),
      flush: () => { if (state.onFlush) state.onFlush(); },
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (key) => (key === 'TEACHER_SIGNOFF_LABELS' ? labels : null) }) },
    Session: { getActiveUser: () => ({ getEmail: () => 'editor-id' }) },
    LockService: { getDocumentLock: () => ({ waitLock() { if (state.lockFails) throw new Error('Lock timeout'); }, releaseLock() {} }) },
  };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync('scripts/apps-script/approval-workflow.gs', 'utf8'), context);
  const sheets = Object.fromEntries(Object.entries(tables).map(([name, t]) => [name, createSheet(context, name, t.headers, t.rows)]));
  state.spreadsheet = { getSheetByName: (name) => sheets[name] ?? null };
  return { context, state, sheets };
}

// vm 的物件跨 realm；scripts.run 也是 JSON 往返。兩者都以 JSON 往返模擬。
const call = (context, fn, request) => JSON.parse(JSON.stringify(context[fn](JSON.parse(JSON.stringify(request)))));

// ---------------------------------------------------------------------------
// 審閱頁：真正的 render 對本機 HTTP 夾具產生
// ---------------------------------------------------------------------------

function indexTemplate(id, sheet) {
  return `---
id:
title: "${id}｜合成夾具"
status: review
source: 合成夾具，非 probe 證據
sheet: ${sheet}
review-briefing: ${BRIEFINGS[id]}
review-version: 1
review-rev:
owner-decision:
---

合成夾具，非 probe 證據。

## Review record
`;
}

let renderCount = 0;
async function render(script, id, dir, tables) {
  const { sheets } = loadAppsScript({ tables });
  const n = ++renderCount;
  served[`/t1-${n}.csv`] = sheets['Track 1_history'].toCsv();
  served[`/t2-${n}.csv`] = sheets['Track 2_discussion'].toCsv();
  served[`/tldr-${n}.csv`] = sheets.site_tldr.toCsv();
  return execFileAsync(process.execPath, [`scripts/content-review/${script}`, id, path.join(dir, id, `${id}.md`)], {
    cwd: ROOT,
    env: { ...process.env, TRACK_1_CSV_URL: `${base}/t1-${n}.csv`, TRACK_2_CSV_URL: `${base}/t2-${n}.csv`, SITE_TLDR_CSV_URL: `${base}/tldr-${n}.csv` },
  });
}

/** 模擬 first officer 發布：把審閱頁 sha256 記成 review-rev。 */
function publish(dir, id) {
  const rev = `sha256:${createHash('sha256').update(fs.readFileSync(path.join(dir, id, `${id}.md`))).digest('hex')}`;
  const file = path.join(dir, id, 'index.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^review-rev:.*$/m, `review-rev: ${rev}`));
  return rev;
}

before(async () => {
  server = http.createServer((req, res) => {
    const body = served[req.url];
    if (body !== undefined) { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8' }); res.end(body); return; }
    res.writeHead(200, { 'content-type': 'text/plain' }); // 背景圖、出處連結的存活檢查
    res.end('ok');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  templateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'writeback-template-'));
  const articles = [['h901', 'Track 1_history', 'render-t1.mjs'], ['d901', 'Track 2_discussion', 'render-t2.mjs'], ['tldr', 'TL;DR 分頁', 'render-t2.mjs']];
  for (const [id, sheet, script] of articles) {
    fs.mkdirSync(path.join(templateDir, id));
    fs.writeFileSync(path.join(templateDir, id, 'index.md'), indexTemplate(id, sheet));
    await render(script, id, templateDir, initialTables());
    publish(templateDir, id);
  }
});

after(() => new Promise((resolve) => server.close(resolve)));

// ---------------------------------------------------------------------------
// 一個「世界」：試算表、審閱紀錄目錄、合成的 Review 留言與決定
// ---------------------------------------------------------------------------

const TAB = { T1: 'Track 1_history', T2: 'Track 2_discussion', TLDR: 'site_tldr' };

function world(options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writeback-'));
  fs.cpSync(templateDir, dir, { recursive: true });
  const loaded = loadAppsScript(options);
  const review = {};
  for (const id of ['h901', 'd901', 'tldr']) {
    const page = fs.readFileSync(path.join(dir, id, `${id}.md`), 'utf8');
    const rev = readFrontmatter(fs.readFileSync(path.join(dir, id, 'index.md'), 'utf8'))['review-rev'];
    review[id] = { rev, page, decision: decisionJson(BRIEFINGS[id], rev), feedback: feedbackJson(BRIEFINGS[id], page) };
  }
  const calls = [];
  let clock = Date.parse('2026-11-25T12:00:00.000Z');
  const deps = {
    dir,
    now: () => new Date((clock += 1000)).toISOString(),
    links: { h901: { 'review-url': SYN_URL }, d901: { 'review-url': SYN_URL }, tldr: { 'review-url': SYN_URL } },
    signers: { 老師A: '老師甲', 老師B: '老師乙' },
    relay: {
      decision: async (url, briefing) => {
        const id = Object.keys(BRIEFINGS).find((k) => BRIEFINGS[k] === briefing);
        return review[id].decision;
      },
      feedback: async () => ({ results: Object.values(review).flatMap((r) => r.feedback.results) }),
    },
    csv: async (track) => ({ ok: true, csv: loaded.sheets[TAB[track]].toCsv() }),
    appsScript: async (fn, request) => { calls.push({ fn, request }); return call(loaded.context, fn, request); },
  };
  return { dir, deps, calls, review, ...loaded };
}

function decisionJson(briefing, rev, decision = 'approve') {
  return {
    code: 0,
    json: {
      result: {
        type: 'review-v1-result', mode: 'decision', briefing, artifact: { rev },
        resolution: { decision }, actor: 'person:編輯甲', at: '2026-11-25T10:00:00.000Z',
      },
      included: [],
    },
  };
}

/** 每一節由「老師A」選取節標題留言 approved。另附 owner 的 binding 決定。 */
function feedbackJson(briefing, page, { skip = [], by = 'person:老師A', edit = (a) => a } = {}) {
  const sections = pageSections(page).map((s) => s.heading);
  let n = Number.parseInt(briefing.slice(-4), 16);
  const annotations = sections.filter((h) => !skip.includes(h)).map((heading) => edit({
    type: 'Annotation', id: ann(++n), briefing, by, kind: 'comment', body: 'approved', target: 'artifact:x',
    selectors: [{ type: 'TextQuoteSelector', exact: heading }],
  }));
  return {
    results: [
      { type: 'review-v1-result', mode: 'decision', briefing, resolution: { decision: 'approve' }, binding: 'yes', actor: 'person:編輯甲', annotations: [] },
      { type: 'review-v1-result', mode: 'feedback', briefing, actor: by, annotations },
    ],
  };
}

const ALL = ['h901', 'd901', 'tldr'];
const codesOf = (plan, id) => plan.articles.find((a) => a.id === id).refusals.map((r) => r.code);

async function planAndApply(w, ids = ALL, consentFor = (planId) => `同意寫入 ${planId}`) {
  const plan = await buildPlan(ids, w.deps);
  fs.writeFileSync(path.join(w.dir, PLAN_FILE), JSON.stringify(plan));
  const out = await applyPlan(plan.planId, { consent: consentFor(plan.planId) }, w.deps);
  return { plan, out };
}

// ---------------------------------------------------------------------------
// 第 3.4 節 A：產生審閱頁時記錄指紋
// ---------------------------------------------------------------------------

test('A 產生審閱頁：sheet-fingerprint 等於同步的指紋，給編輯區印 8 字元短碼', () => {
  const t1 = loadAppsScript().sheets['Track 1_history'];
  const record = Object.fromEntries(T1F.map((f) => [f, t1.value(3, f)]));
  const expected = fingerprintPublishedRow(SHEET_KEYS.TRACK_1, record);
  const fm = readFrontmatter(fs.readFileSync(path.join(templateDir, 'h901', 'index.md'), 'utf8'));
  assert.equal(fm['sheet-fingerprint'], expected);
  assert.match(fs.readFileSync(path.join(templateDir, 'h901', 'h901.md'), 'utf8'), new RegExp(`> 版本短碼 \`${expected.slice(0, 8)}\``));

  const t2 = loadAppsScript().sheets['Track 2_discussion'];
  const d901 = Object.fromEntries(T2F.map((f) => [f, t2.value(3, f)]));
  assert.equal(readFrontmatter(fs.readFileSync(path.join(templateDir, 'd901', 'index.md'), 'utf8'))['sheet-fingerprint'],
    fingerprintPublishedRow(SHEET_KEYS.TRACK_2, d901, 2), 'T2 用同步的序號（第 2 個非空列）');

  const tldr = parseSheetFingerprint(readFrontmatter(fs.readFileSync(path.join(templateDir, 'tldr', 'index.md'), 'utf8'))['sheet-fingerprint']);
  assert.deepEqual(tldr.map(([key]) => key), ['0', '1', '2', '3'], 'tldr 記四列');
  const page = fs.readFileSync(path.join(templateDir, 'tldr', 'tldr.md'), 'utf8');
  for (const [key, fp] of tldr) assert.ok(page.includes(`order ${key} \`${fingerprintShortCode(fp)}\``));
});

test('A 標題解析失敗（signoff_by3-ˇ）：審閱頁照常產生，不記指紋，並移除舊的 sheet-fingerprint', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writeback-render-'));
  fs.cpSync(path.join(templateDir, 'h901'), path.join(dir, 'h901'), { recursive: true });
  const tables = initialTables();
  tables['Track 1_history'].headers = T1_HEADERS.map((h) => (h.startsWith('signoff_by') ? 'signoff_by3-ˇ（簽核老師）' : h));
  await render('render-t1.mjs', 'h901', dir, tables);
  const page = fs.readFileSync(path.join(dir, 'h901', 'h901.md'), 'utf8');
  assert.match(page, /> 版本短碼：無法計算（標題解析失敗：第 \d+ 欄的標題「signoff_by3-ˇ（簽核老師）」對不到任何預期欄位/);
  assert.match(page, /## 左半邊｜憲法原則/, '審閱內容照常產生');
  assert.equal(readFrontmatter(fs.readFileSync(path.join(dir, 'h901', 'index.md'), 'utf8'))['sheet-fingerprint'], undefined);
});

// ---------------------------------------------------------------------------
// 正常路徑：plan → owner 點名同意 → apply → 同步通過（AC-5 單元部分）
// ---------------------------------------------------------------------------

test('正常路徑：三篇全部寫入；T1 寫入簽核三欄；status 讀回 Approved；紀錄分頁每格一筆', async () => {
  const w = world();
  const { plan, out } = await planAndApply(w);
  assert.deepEqual(plan.articles.map((a) => a.refusals), [[], [], []]);
  assert.deepEqual(out.written.map((x) => x.id), ALL);
  assert.deepEqual(out.refused, []);
  const t1 = w.sheets['Track 1_history'];
  const row = t1.rowOf('h901');
  assert.equal(t1.displayOf(row, 'status'), 'Approved');
  assert.equal(t1.value(row, 'signoff_by'), '老師甲');
  assert.match(t1.value(row, 'signoff_ref'), /^review briefing:a1a1[0-9a-f]{28} v1 ann:annotation:\d{32},annotation:\d{32}$/);
  assert.equal(t1.value(row, 'approved_by'), 'editor-id', 'approved_by 由 Apps Script 的登入身分決定，不由 Node 提供');
  assert.equal(t1.displayOf(t1.rowOf('h900'), 'status'), 'Needs review', '同表其他列不動');
  assert.ok(w.sheets.site_tldr.grid.slice(1).every((_, i) => w.sheets.site_tldr.displayOf(i + 2, 'status') === 'Approved'), 'tldr 四列一起寫');
  // 紀錄分頁：T1 9 格（6 審核欄 + 3 簽核欄）、T2 6 格、tldr 4 列 × 6 格
  assert.equal(w.sheets['審核寫回紀錄'].grid.length - 1, 9 + 6 + 24);
  // repo 紀錄不含 email、Review 顯示名稱、連結
  const record = fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8');
  assert.match(record, /寫回試算表 `Track 1_history`：批次 `wb-[0-9a-f]{8}-h901-\d{8}T\d{6}Z`/);
  for (const banned of ['editor-id', '老師A', 'review.spacedock.md', 'http']) assert.ok(!record.split('## Review record')[1].includes(banned), banned);
});

test('AC-5 寫入的值讓同步通過：buildTrack1／buildTrack2 0 錯誤，076 摘要把 T1 列判為有效', async () => {
  const w = world();
  await planAndApply(w);
  const errors = [];
  const t1 = buildTrack1(w.sheets['Track 1_history'].toCsv(), errors);
  assert.deepEqual(errors, []);
  assert.deepEqual(t1.map((r) => r.id), ['h901']);
  const t2 = buildTrack2(w.sheets['Track 2_discussion'].toCsv(), errors);
  assert.deepEqual(errors, []);
  assert.deepEqual(t2.map((r) => r.id), ['d901']);
  const rows = parseCSVRows(w.sheets['Track 1_history'].toCsv());
  const map = buildColumnMap(rows, COLUMNS_BY_GROUP[TRACK_1], TRACK_1, []);
  const summary = summarizeSignoffs(toRecords(rows, map), SHEET_KEYS.TRACK_1, map);
  assert.deepEqual(summary.valid.map((r) => [r.id, r.by]), [['h901', '老師甲']]);
  assert.deepEqual(summary.invalid, []);
});

// ---------------------------------------------------------------------------
// AC-1：沒有 owner 的 binding approve 就不寫
// ---------------------------------------------------------------------------

const AC1 = [
  ['決定缺漏（decision 結束碼 3）', (r) => { r.decision = { code: 3, stderr: '', json: null }; }, 'X1'],
  ['決定為 revise', (r) => { r.decision = decisionJson(BRIEFINGS.h901, r.rev, 'revise'); }, 'X1'],
  ['決定為 hold', (r) => { r.decision = decisionJson(BRIEFINGS.h901, r.rev, 'hold'); }, 'X1'],
  ['feedback 標 binding: no', (r) => { r.feedback.results[0].binding = 'no (not the owner)'; }, 'X1'],
  ['決定的 briefing 不符', (r) => { r.decision.json.result.briefing = 'briefing:' + 'f'.repeat(32); }, 'X1'],
  ['result.artifact.rev 不符', (r) => { r.decision.json.result.artifact.rev = 'sha256:' + '0'.repeat(64); }, 'X2'],
];
for (const [name, arrange, code] of AC1) {
  test(`AC-1 ${name}：plan 列為 ${code}，apply 不呼叫 Apps Script`, async () => {
    const w = world();
    arrange(w.review.h901);
    const { plan, out } = await planAndApply(w, ['h901']);
    assert.ok(codesOf(plan, 'h901').includes(code), JSON.stringify(plan.articles[0].refusals));
    assert.equal(w.calls.length, 0);
    assert.deepEqual(out.written, []);
    assert.equal(w.sheets['Track 1_history'].displayOf(3, 'status'), 'Needs review');
  });
}

test('AC-1／X2 本機審閱頁被改過（sha256 不等於 review-rev）：不寫', async () => {
  const w = world();
  fs.appendFileSync(path.join(w.dir, 'h901', 'h901.md'), '\n多一行\n');
  const { plan } = await planAndApply(w, ['h901']);
  assert.ok(codesOf(plan, 'h901').includes('X2'));
  assert.equal(w.calls.length, 0);
});

// ---------------------------------------------------------------------------
// AC-2：每個 ## 節都要有採計的 approved
// ---------------------------------------------------------------------------

test('AC-2 節清單由審閱頁標題解析：T1 兩節、T2 三節、tldr 一節', () => {
  const sections = (id) => pageSections(fs.readFileSync(path.join(templateDir, id, `${id}.md`), 'utf8')).map((s) => s.heading);
  assert.deepEqual(sections('h901'), ['左半邊｜憲法原則', '右半邊｜大法官解釋']);
  assert.deepEqual(sections('d901'), ['出處資訊', '重點整理', '貓頭鷹短評']);
  assert.deepEqual(sections('tldr'), ['1 分鐘看懂']);
});

const AC2 = [
  ['T2 少一節（貓頭鷹短評）', 'd901', { skip: ['貓頭鷹短評'] }],
  ['T1 少一節', 'h901', { skip: ['右半邊｜大法官解釋'] }],
  ['只有 suggestion', 'h901', { edit: (a) => ({ ...a, kind: 'suggestion' }) }],
  ['內文為 approved!', 'h901', { edit: (a) => ({ ...a, body: 'approved!' }) }],
  ['留言屬於舊版（earlierVersion）', 'h901', { edit: (a) => ({ ...a, earlierVersion: 1 }) }],
  ['留言屬於別的 briefing', 'h901', { edit: (a) => ({ ...a, briefing: 'briefing:' + 'e'.repeat(32) }) }],
  ['選取文字定位不到', 'h901', { edit: (a) => ({ ...a, selectors: [{ type: 'TextQuoteSelector', exact: '不在頁面上的字' }] }) }],
  ['沒登入代號以外的 agent 留言', 'h901', { by: 'agent:helper' }],
  ['owner 自己的 approved', 'h901', { by: 'person:編輯甲' }],
];
for (const [name, id, options] of AC2) {
  test(`AC-2 ${name}：X3，不呼叫 Apps Script`, async () => {
    const w = world();
    w.review[id].feedback = feedbackJson(BRIEFINGS[id], w.review[id].page, options);
    const { plan } = await planAndApply(w, [id]);
    assert.ok(codesOf(plan, id).includes('X3'), JSON.stringify(plan.articles[0].refusals));
    assert.equal(w.calls.length, 0);
  });
}

test('AC-2 選取節內唯一出現的字句也算該節；大小寫與前後空白不拘', () => {
  const page = fs.readFileSync(path.join(templateDir, 'h901', 'h901.md'), 'utf8');
  const annotations = collectAnnotations({ results: [{ briefing: BRIEFINGS.h901, annotations: [
    { id: ann(1), by: 'person:老師A', kind: 'comment', body: '  Approved ', selectors: [{ exact: '合成原則內文' }] },
    { id: ann(2), by: 'person:老師B', kind: 'comment', body: 'APPROVED', anchor: { exact: '合成紅線句' } },
  ] }] });
  const { sections } = sectionSignoffs({ page, annotations, briefing: BRIEFINGS.h901, owner: 'person:編輯甲' });
  assert.deepEqual(sections.map((s) => [s.heading, s.annotationIds, s.signerNames]), [
    ['左半邊｜憲法原則', [ann(1)], ['老師A']],
    ['右半邊｜大法官解釋', [ann(2)], ['老師B']],
  ]);
});

test('X10 簽核者沒有老師代稱對照：不寫，不猜代稱', async () => {
  const w = world();
  w.deps.signers = {};
  const { plan } = await planAndApply(w, ['h901']);
  assert.ok(codesOf(plan, 'h901').includes('X10'));
  assert.equal(w.calls.length, 0);
});

// ---------------------------------------------------------------------------
// AC-3：第一期沒有 owner 點名同意就不寫
// ---------------------------------------------------------------------------

test('AC-3 同意沒有點名計畫編號：整批不寫，Apps Script 呼叫 0 次', async () => {
  const w = world();
  await assert.rejects(planAndApply(w, ALL, () => '好，寫吧'), /沒有點名計畫編號/);
  assert.equal(w.calls.length, 0);
});

test('AC-3 點名了別的計畫編號：整批不寫', async () => {
  const w = world();
  await assert.rejects(planAndApply(w, ALL, (id) => `同意寫入 ${id === '00000000' ? '11111111' : '00000000'}`), /沒有點名計畫編號/);
  assert.equal(w.calls.length, 0);
});

test('AC-3 計畫產生後內容被改：該篇 X6，其餘照寫', async () => {
  const w = world();
  const plan = await buildPlan(ALL, w.deps);
  fs.writeFileSync(path.join(w.dir, PLAN_FILE), JSON.stringify(plan));
  w.sheets['Track 1_history'].set(3, 'title', '計畫後被改的大標題');
  const out = await applyPlan(plan.planId, { consent: `同意寫入 ${plan.planId}` }, w.deps);
  assert.deepEqual(out.refused.map((r) => [r.id, r.code]), [['h901', 'X6']]);
  assert.deepEqual(w.calls.map((c) => c.request.sheet), ['Track 2_discussion', 'site_tldr']);
});

test('AC-3／X13 計畫產生後多了一則留言（檢查結果改變）：該篇不寫', async () => {
  const w = world();
  const plan = await buildPlan(['h901'], w.deps);
  fs.writeFileSync(path.join(w.dir, PLAN_FILE), JSON.stringify(plan));
  w.review.h901.feedback.results[1].annotations.push({ id: ann(99), briefing: BRIEFINGS.h901, by: 'person:老師B', kind: 'comment', body: 'approved', selectors: [{ exact: '左半邊｜憲法原則' }] });
  const out = await applyPlan(plan.planId, { consent: `同意寫入 ${plan.planId}` }, w.deps);
  assert.deepEqual(out.refused.map((r) => r.code), ['X13']);
  assert.equal(w.calls.length, 0);
});

test('X13 計畫檔被改過（內容與編號不符）：整批不寫', async () => {
  const w = world();
  const plan = await buildPlan(['h901'], w.deps);
  plan.articles[0].signoffBy = '老師乙';
  fs.writeFileSync(path.join(w.dir, PLAN_FILE), JSON.stringify(plan));
  await assert.rejects(applyPlan(plan.planId, { consent: `同意寫入 ${plan.planId}` }, w.deps), /檔案被改過/);
  assert.equal(w.calls.length, 0);
});

test('owner 排除某幾篇：被排除的不寫；同一計畫不重複寫同一篇', async () => {
  const w = world();
  const { out, plan } = await planAndApply(w, ALL, (id) => `同意寫入 ${id}，排除 d901、tldr`);
  assert.deepEqual(out.written.map((x) => x.id), ['h901']);
  assert.deepEqual(out.excluded, ['d901', 'tldr']);
  const again = await applyPlan(plan.planId, { consent: `同意寫入 ${plan.planId}` }, w.deps);
  assert.deepEqual(again.refused.map((r) => [r.id, r.code]), [['h901', 'X13']]);
  assert.deepEqual(again.written.map((x) => x.id), ['d901', 'tldr']);
});

test('parseConsent 只認「同意寫入 <8 位十六進位>」', () => {
  assert.deepEqual(parseConsent('同意寫入 1a2b3c4d'), { planId: '1a2b3c4d', excluded: [] });
  assert.deepEqual(parseConsent('同意寫入1a2b3c4d，排除 h3、h5'), { planId: '1a2b3c4d', excluded: ['h3', 'h5'] });
  assert.equal(parseConsent('同意寫入 1a2b3c4d5'), null, '9 位不算');
  assert.equal(parseConsent('同意 1a2b3c4d'), null);
});

// ---------------------------------------------------------------------------
// AC-4：內容在審閱頁產生後被改過就不寫
// ---------------------------------------------------------------------------

async function expectX6(mutate, id) {
  const w = world();
  mutate(w.sheets);
  const plan = await buildPlan([id], w.deps);
  assert.ok(codesOf(plan, id).includes('X6'), JSON.stringify(plan.articles[0].refusals));
}

for (const field of T1F) {
  test(`AC-4 T1 改 ${field}：X6`, () => expectX6((s) => s['Track 1_history'].set(3, field === 'id' ? 'title' : field, field === 'year' ? '1991' : `${field} 被改`), 'h901'));
}
for (const field of [...T2F.filter((f) => f !== 'id'), 'case_ref', 'stance']) {
  const value = { views: '7', sticky: 'TRUE', year: '2026' }[field] ?? `${field} 被改`;
  test(`AC-4 T2 改 ${field}：X6`, () => expectX6((s) => s['Track 2_discussion'].set(3, field, value), 'd901'));
}
test('AC-4 T2 前面插入一列（序號改變）：X6', () => expectX6((s) => {
  const sheet = s['Track 2_discussion'];
  sheet.grid.splice(1, 0, sheet.headers.map((h) => ({ id: 'd899', title: '插入的列', category: 'Reels' })[fieldOf(h)] ?? ''));
}, 'd901'));
test('AC-4 tldr 改其中一點：X6', () => expectX6((s) => s.site_tldr.set(4, 'text', '被改的說明'), 'tldr'));
test('AC-4 tldr 多一點（order 4）：X6', () => expectX6((s) => {
  const sheet = s.site_tldr;
  sheet.grid.push(sheet.headers.map((h) => ({ order: '4', label: '多的', text: '多的' })[fieldOf(h)] ?? ''));
}, 'tldr'));

test('AC-4 只改審核欄或簽核欄不算改內容：照樣可寫', async () => {
  const w = world();
  w.sheets['Track 1_history'].set(3, 'reject_reason', '舊原因');
  w.sheets['Track 1_history'].set(3, 'signoff_by', '舊老師');
  const plan = await buildPlan(['h901'], w.deps);
  assert.deepEqual(plan.articles[0].refusals, []);
});

test('AC-4／X5 沒有 sheet-fingerprint（舊版審閱頁）：X5', async () => {
  const w = world();
  const file = path.join(w.dir, 'h901', 'index.md');
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^sheet-fingerprint:.*\n/m, ''));
  const plan = await buildPlan(['h901'], w.deps);
  assert.ok(codesOf(plan, 'h901').includes('X5'));
});

test('X5 index.md 的 sheet-fingerprint 與審閱頁短碼不符（index.md 被手改）：X5', async () => {
  const w = world();
  const file = path.join(w.dir, 'h901', 'index.md');
  const fp = readFrontmatter(fs.readFileSync(file, 'utf8'))['sheet-fingerprint'];
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(fp, 'f'.repeat(64)));
  const plan = await buildPlan(['h901'], w.deps);
  assert.ok(codesOf(plan, 'h901').includes('X5'));
});

test('AC-4 指紋比對是 64 字元全等：只改到後段字元的偽造值也被擋', async () => {
  const w = world();
  const file = path.join(w.dir, 'h901', 'index.md');
  const fp = readFrontmatter(fs.readFileSync(file, 'utf8'))['sheet-fingerprint'];
  // 偽造值與真值前 8 字元相同，所以審閱頁短碼檢查（X5）通過；只有全等比對能擋下。
  const forged = fp.slice(0, 8) + (fp[8] === '0' ? '1' : '0') + fp.slice(9);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(fp, forged));
  const plan = await buildPlan(['h901'], w.deps);
  assert.deepEqual(codesOf(plan, 'h901'), ['X6']);
});

// ---------------------------------------------------------------------------
// X7、X8、X9：試算表讀取與標題
// ---------------------------------------------------------------------------

test('X8 T1 標題打錯（signoff_by3-ˇ）：Node 拒絕；Apps Script 也拒絕', async () => {
  const w = world();
  const sheet = w.sheets['Track 1_history'];
  sheet.headers[sheet.headers.findIndex((h) => h.startsWith('signoff_by'))] = 'signoff_by3-ˇ（簽核老師）';
  sheet.grid[0] = sheet.headers.slice();
  const plan = await buildPlan(['h901'], w.deps);
  assert.ok(codesOf(plan, 'h901').includes('X8'));
  const fp = readFrontmatter(fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8'))['sheet-fingerprint'];
  const res = call(w.context, 'approveRowsFromReview', gsRequest({ rows: [{ key: 'h901', fingerprint: fp }] }));
  assert.equal(res.refused.code, 'X8');
  assert.match(res.refused.message, /缺少簽核欄位「signoff_by」/);
});

test('X9 id 重複：Node 拒絕；Apps Script 也拒絕', async () => {
  const w = world();
  const sheet = w.sheets['Track 1_history'];
  sheet.grid.push(sheet.grid[2].slice());
  const plan = await buildPlan(['h901'], w.deps);
  assert.ok(codesOf(plan, 'h901').includes('X9'));
  const fp = readFrontmatter(fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8'))['sheet-fingerprint'];
  assert.equal(call(w.context, 'approveRowsFromReview', gsRequest({ rows: [{ key: 'h901', fingerprint: fp }] })).refused.code, 'X9');
});

test('X7 發布版連續 8 次未算完：不寫，不讀內容', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'writeback-x7-'));
  fs.cpSync(templateDir, dir, { recursive: true });
  const csv = loadAppsScript().sheets['Track 1_history'].toCsv().replace(/"Needs review"/g, '"載入中…"');
  let requests = 0;
  const deps = {
    ...defaultDeps(dir, { fetchIO: { fetch: async () => { requests++; return new Response(csv); }, sleep: async () => {}, log: () => {}, delayScale: 0 } }),
    relay: world().deps.relay,
  };
  const save = process.env.TRACK_1_CSV_URL;
  process.env.TRACK_1_CSV_URL = `${base}/unused.csv`;
  try {
    const plan = await buildPlan(['h901'], deps);
    assert.ok(codesOf(plan, 'h901').includes('X7'), JSON.stringify(plan.articles[0].refusals));
    assert.equal(requests, 8);
  } finally {
    if (save === undefined) delete process.env.TRACK_1_CSV_URL; else process.env.TRACK_1_CSV_URL = save;
  }
});

// ---------------------------------------------------------------------------
// Apps Script：approveRowsFromReview 的拒絕、乾跑、還原（AC-6、AC-7、AC-9 的單元部分）
// ---------------------------------------------------------------------------

function gsRequest(overrides = {}) {
  return {
    batchId: 'wb-0000000a-h901-20261125T120000Z',
    dryRun: false,
    sheet: 'Track 1_history',
    rows: [],
    signoff: { by: '老師甲', ref: `review ${BRIEFINGS.h901} v1 ann:${ann(1)},${ann(2)}` },
    source: { briefing: BRIEFINGS.h901, version: '1', rev: `sha256:${'0'.repeat(64)}`, decisionAt: '2026-11-25T10:00:00.000Z' },
    ...overrides,
  };
}

function h901Request(w, overrides = {}) {
  const fp = readFrontmatter(fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8'))['sheet-fingerprint'];
  return gsRequest({ rows: [{ key: 'h901', fingerprint: fp }], ...overrides });
}

const GUARDED = ['review_decision', 'review_fingerprint', 'approved_by', 'approved_at', 'approved_fingerprint', 'reject_reason', 'signoff_by', 'signoff_ref', 'signoff_fingerprint'];
const guarded = (sheet) => sheet.grid.slice(1).map((_, i) => GUARDED.map((f) => sheet.value(i + 2, f)));

for (const [name, ref] of [
  ['含 https 連結', `review ${BRIEFINGS.h901} v1 ann:${ann(1)} https://example.test`],
  ['含 /r/', `review ${BRIEFINGS.h901} v1 ann:/r/abc`],
  ['含 #', `review ${BRIEFINGS.h901} v1 ann:${ann(1)}#x`],
  ['是分享連結本身', SYN_URL],
  ['舊選單的留言連結', 'https://docs.google.com/spreadsheets/d/fixture/edit?disco=AAAA'],
  ['空白', ''],
]) {
  test(`AC-7 signoff_ref ${name}：Node 與 Apps Script 兩端都拒絕，不寫任何格`, () => {
    assert.equal(isReviewSignoffRef(ref), false);
    const w = world();
    const before = guarded(w.sheets['Track 1_history']);
    const res = call(w.context, 'approveRowsFromReview', h901Request(w, { signoff: { by: '老師甲', ref } }));
    assert.equal(res.ok, false);
    assert.equal(res.refused.code, 'X10');
    assert.deepEqual(guarded(w.sheets['Track 1_history']), before);
  });
}

test('signoff_ref 格式：Node 與 Apps Script 判定相同', () => {
  const { context } = loadAppsScript();
  const cases = [
    `review ${BRIEFINGS.h901} v1 ann:${ann(1)}`, `review ${BRIEFINGS.h901} v12 ann:${ann(1)},${ann(2)}`,
    `review ${BRIEFINGS.h901} v0 ann:${ann(1)}`, `review briefing:abc v1 ann:${ann(1)}`, `review ${BRIEFINGS.h901} v1 ann:`,
    `review ${BRIEFINGS.h901} v1 ann:${ann(1)} `, `REVIEW ${BRIEFINGS.h901} v1 ann:x`, `review ${BRIEFINGS.h901} v1 ann:http`,
  ];
  for (const ref of cases) assert.equal(context.isReviewSignoffRef_(ref), isReviewSignoffRef(ref), ref);
  assert.deepEqual(cases.map(isReviewSignoffRef), [true, true, false, false, false, false, false, false]);
});

test('X10 signoff_by 不在代稱清單；T2 不接受簽核；T1 必須附簽核', () => {
  const w = world();
  assert.equal(call(w.context, 'approveRowsFromReview', h901Request(w, { signoff: { by: '老師甲、老師丙', ref: gsRequest().signoff.ref } })).refused.code, 'X10');
  assert.equal(call(w.context, 'approveRowsFromReview', h901Request(w, { signoff: null })).refused.code, 'X10');
  const d = readFrontmatter(fs.readFileSync(path.join(w.dir, 'd901', 'index.md'), 'utf8'))['sheet-fingerprint'];
  const t2 = call(w.context, 'approveRowsFromReview', gsRequest({ sheet: 'Track 2_discussion', rows: [{ key: 'd901', fingerprint: d }] }));
  assert.equal(t2.refused.code, 'X10');
});

test('X11 Apps Script 端指紋與請求不符：不寫', () => {
  const w = world();
  const before = guarded(w.sheets['Track 1_history']);
  const res = call(w.context, 'approveRowsFromReview', gsRequest({ rows: [{ key: 'h901', fingerprint: 'e'.repeat(64) }] }));
  assert.equal(res.refused.code, 'X11');
  assert.match(res.refused.message, /內容與審閱頁不同/);
  assert.deepEqual(guarded(w.sheets['Track 1_history']), before);
});

test('AC-6 寫入期間內容變動：X11，所有審核欄與簽核欄回到快照值，不留紀錄', () => {
  const w = world();
  const sheet = w.sheets['Track 1_history'];
  sheet.set(3, 'reject_reason', '舊原因');
  sheet.set(3, 'signoff_by', '舊老師');
  const before = guarded(sheet);
  w.state.onFlush = () => { w.state.onFlush = null; sheet.set(3, 'content', '寫入期間被改'); };
  const res = call(w.context, 'approveRowsFromReview', h901Request(w));
  assert.equal(res.refused.code, 'X11');
  assert.match(res.refused.message, /審核期間內容已變更/);
  assert.deepEqual(guarded(sheet), before);
  assert.equal(w.sheets['審核寫回紀錄'].grid.length, 1);
});

test('AC-6 status 公式沒有變成 Approved：X11，全部還原', () => {
  const w = world();
  const before = guarded(w.sheets['Track 1_history']);
  w.sheets['Track 1_history'].brokenStatus = true;
  const res = call(w.context, 'approveRowsFromReview', h901Request(w));
  assert.equal(res.refused.code, 'X11');
  assert.match(res.refused.message, /狀態公式未產生 Approved/);
  assert.deepEqual(guarded(w.sheets['Track 1_history']), before);
});

test('AC-9 dryRun：做完全部檢查、回傳將寫入的值，不寫任何格、不留紀錄', async () => {
  const w = world();
  const before = JSON.stringify(Object.values(w.sheets).map((s) => s.grid));
  const res = call(w.context, 'approveRowsFromReview', h901Request(w, { dryRun: true }));
  assert.equal(res.ok, true);
  assert.equal(res.dryRun, true);
  assert.equal(res.written[0].fields.review_decision, 'Approved');
  assert.equal(res.written[0].fields.signoff_by, '老師甲');
  assert.equal(JSON.stringify(Object.values(w.sheets).map((s) => s.grid)), before);
  // writeback apply --dry-run 不需要同意，也不寫 index.md 或計畫的 applied
  const plan = await buildPlan(['h901'], w.deps);
  fs.writeFileSync(path.join(w.dir, PLAN_FILE), JSON.stringify(plan));
  const out = await applyPlan(plan.planId, { dryRun: true }, w.deps);
  assert.deepEqual(out.written.map((x) => x.id), ['h901']);
  assert.equal(w.calls[0].request.dryRun, true);
  assert.equal(JSON.stringify(Object.values(w.sheets).map((s) => s.grid)), before);
  assert.ok(!fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8').includes('寫回試算表'));
});

test('X12 取不到文件鎖、缺紀錄分頁、批次編號重複：不寫', () => {
  const w = world();
  w.state.lockFails = true;
  assert.equal(call(w.context, 'approveRowsFromReview', h901Request(w)).refused.code, 'X12');
  w.state.lockFails = false;
  assert.equal(call(w.context, 'approveRowsFromReview', h901Request(w)).ok, true);
  const again = call(w.context, 'approveRowsFromReview', h901Request(w));
  assert.equal(again.refused.code, 'X12');
  assert.match(again.refused.message, /已經用過/);
  const noLog = loadAppsScript({ tables: Object.fromEntries(Object.entries(initialTables()).filter(([name]) => name !== '審核寫回紀錄')) });
  const r = call(noLog.context, 'approveRowsFromReview', gsRequest({ rows: [{ key: 'h901', fingerprint: h901Request(w).rows[0].fingerprint }] }));
  assert.equal(r.refused.code, 'X12');
  assert.match(r.refused.message, /缺少「審核寫回紀錄」分頁/);
});

test('Apps Script 不接受列號：以 id 找列，請求的 key 不存在就 X9', () => {
  const w = world();
  const res = call(w.context, 'approveRowsFromReview', gsRequest({ rows: [{ key: '3', fingerprint: 'a'.repeat(64) }] }));
  assert.equal(res.refused.code, 'X9');
});

// ---------------------------------------------------------------------------
// AC-8：退回只還原自己寫入且未被改過的格
// ---------------------------------------------------------------------------

test('AC-8 undo：未被改過的格回到舊值，寫入後被改過的格保持現值並列入回報，status 回到寫入前', async () => {
  const w = world();
  const sheet = w.sheets['Track 1_history'];
  sheet.set(3, 'reject_reason', '寫入前的原因');
  const before = guarded(sheet);
  const statusBefore = sheet.displayOf(3, 'status');
  const { out } = await planAndApply(w, ['h901']);
  const batchId = out.written[0].batchId;
  assert.equal(sheet.displayOf(3, 'status'), 'Approved');
  sheet.set(3, 'signoff_by', '有人手改');
  const res = await undoBatch(batchId, w.deps);
  assert.equal(res.ok, true);
  assert.deepEqual(res.skipped.map((s) => [s.key, s.field, s.reason]), [['h901', 'signoff_by', '寫入後已被改過']]);
  assert.equal(res.restored.length, 8);
  assert.equal(sheet.value(3, 'signoff_by'), '有人手改', '被改過的格不動');
  const expected = before.map((line) => line.slice());
  expected[1][GUARDED.indexOf('signoff_by')] = '有人手改';
  assert.deepEqual(guarded(sheet), expected, '其餘格回到寫入前');
  assert.equal(sheet.displayOf(3, 'status'), statusBefore);
  assert.deepEqual(res.status, [{ key: 'h901', status: statusBefore }]);
  const log = w.sheets['審核寫回紀錄'];
  assert.ok(log.grid.slice(1).every((line) => line[LOG_FIELDS.indexOf('undone_at')] !== ''), '每一筆都標 undone_at');
  assert.match(fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8'), /退回寫回批次 `wb-.*`：還原 8 格，未還原 1 格/);
  const twice = await undoBatch(batchId, w.deps);
  assert.equal(twice.refused.code, 'U2');
});

// ---------------------------------------------------------------------------
// AC-10 單元部分：選單仍走同一個核心，Apps Script 與 Node 常數一致
// ---------------------------------------------------------------------------

// 選單行為不變的單元證據是 tests/teacher-signoff.test.mjs 的選單測試：本票抽出共用核心後一字未改仍全過。
test('AC-10 onOpen 選單項目不變（D-2 執行前不拿掉核可與拒絕）', () => {
  const { context } = loadAppsScript();
  const items = [];
  const menu = { addItem: (label, fn) => { items.push([label, fn]); return menu; }, addSeparator: () => menu, addToUi: () => {} };
  context.SpreadsheetApp.getUi = () => ({ createMenu: () => menu });
  context.onOpen();
  assert.deepEqual(items.map(([, fn]) => fn), ['installApprovalFormulas', 'approveActiveRows', 'approveActiveRowsWithSignoff', 'promptRejectActiveRows']);
});

test('紀錄分頁欄位：Apps Script 常數與設計第四節相同', () => {
  const { context } = loadAppsScript();
  assert.deepEqual([...vm.runInContext('WRITEBACK_LOG_FIELDS', context)], LOG_FIELDS);
  assert.deepEqual([...vm.runInContext('REVIEW_WRITEBACK_SHEETS', context)], Object.values(TAB));
});

// ---------------------------------------------------------------------------
// CLI：輸出不含連結（AC-7）
// ---------------------------------------------------------------------------

test('AC-7 CLI plan：真的 subspace-relay-client 換成合成腳本，stdout、計畫檔、index.md 都不含連結', async () => {
  const w = world();
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'writeback-relay-'));
  fs.writeFileSync(path.join(fake, 'review.json'), JSON.stringify(w.review));
  fs.writeFileSync(path.join(w.dir, 'links.local.json'), JSON.stringify(w.deps.links));
  fs.writeFileSync(path.join(w.dir, 'signers.local.json'), JSON.stringify(w.deps.signers));
  // 合成的 relay：讀 review.json 回答 decision 與 feedback，並在 stderr 印出連結（看程式會不會轉印）。
  const bin = path.join(fake, 'relay.mjs');
  fs.writeFileSync(bin, `#!/usr/bin/env node
import fs from 'node:fs';
const review = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(fake, 'review.json'))}, 'utf8'));
const [cmd, url, , briefing] = process.argv.slice(2);
process.stderr.write('reading ' + url + '\\n');
if (cmd === 'decision') {
  const r = Object.values(review).find((x) => x.decision.json.result.briefing === briefing);
  process.stdout.write(JSON.stringify(r.decision.json));
} else {
  process.stdout.write(JSON.stringify({ results: Object.values(review).flatMap((x) => x.feedback.results) }));
}
`);
  fs.chmodSync(bin, 0o755);
  const tables = initialTables();
  served['/cli-t1.csv'] = loadAppsScript({ tables }).sheets['Track 1_history'].toCsv();
  const child = await execFileAsync(process.execPath, ['scripts/content-review/writeback.mjs', 'plan', 'h901'], {
    cwd: ROOT,
    env: { ...process.env, CONTENT_REVIEW_DIR: w.dir, REVIEW_RELAY_BIN: bin, TRACK_1_CSV_URL: `${base}/cli-t1.csv` },
  });
  assert.match(child.stdout, /可寫入 1 篇/);
  const planId = child.stdout.match(/寫回計畫 ([0-9a-f]{8})/)[1];
  assert.match(child.stdout, new RegExp(`回覆「同意寫入 ${planId}」`));
  const plan = JSON.parse(fs.readFileSync(path.join(w.dir, PLAN_FILE), 'utf8'));
  assert.equal(planIdOf(plan.articles), planId);
  for (const text of [child.stdout, child.stderr, fs.readFileSync(path.join(w.dir, PLAN_FILE), 'utf8'), fs.readFileSync(path.join(w.dir, 'h901', 'index.md'), 'utf8')]) {
    assert.ok(!text.includes(SYN_URL), 'no share link');
    assert.ok(!text.includes('/r/'), 'no /r/ path');
  }
});

test('AC-7 relay 錯誤訊息裡的連結在輸出前被遮掉', async () => {
  const w = world();
  w.deps.relay.decision = async () => ({ code: 1, stderr: `decision: server error for ${SYN_URL}` });
  const lines = [];
  w.deps.relay.feedback = async () => { throw new Error(`failed ${SYN_URL}`); };
  assert.equal(await main(['plan', 'h901'], w.deps, (s) => lines.push(s)), 0);
  const text = lines.join('\n') + fs.readFileSync(path.join(w.dir, PLAN_FILE), 'utf8');
  assert.ok(text.includes('X12'));
  assert.ok(!text.includes(SYN_URL) && !text.includes('/r/'));
});
