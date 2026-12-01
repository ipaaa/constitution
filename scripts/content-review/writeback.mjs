#!/usr/bin/env node
// Write an owner's Spacedock Review approval back to the SSOT sheet (feature 080, phase 1).
//
//   node scripts/content-review/writeback.mjs plan <row-id>... | --approved
//       Read-only. Checks every article and saves a local plan (docs/content-review/writeback-plan.local.json,
//       not in git). Prints the batch list and the plan id (first 8 hex of the plan's sha256).
//   node scripts/content-review/writeback.mjs apply <plan-id> --consent "<owner's reply>"
//       Writes the sheet. Only after the owner replied 「同意寫入 <plan-id>」 (optionally 「，排除 h3、h5」).
//       Redoes every check; an article whose result differs from the plan is not written (X13).
//       Each article is one Apps Script call (approveRowsFromReview): all of its rows, or none.
//   node scripts/content-review/writeback.mjs apply <plan-id> --dry-run
//       Same checks; Apps Script checks under the lock and returns what it would write. Writes no cell.
//   node scripts/content-review/writeback.mjs undo <batch-id>
//       Apps Script undoReviewWriteback: restores only cells that still hold the value this batch wrote.
//
// Refusal codes X1–X13 are defined in docs/constitution-features/080-review-signoff-writeback.md 第 3.6 節.
// Share links come only from links.local.json and never appear in any output, file or sheet cell.
// This script never runs the site sync and never writes src/data/.
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchSettledCSV } from '../sync-content.mjs';
import { fingerprintShortCode } from '../content-fingerprint.mjs';
import { envUrl, fingerprintsFromCsv, TRACKS } from './sheet.mjs';
import { pageShortCodes, parseSheetFingerprint, readFrontmatter } from './sheet-fingerprint.mjs';

export const PLAN_FILE = 'writeback-plan.local.json';
export const SIGNERS_FILE = 'signers.local.json';
const DEFAULT_DIR = process.env.CONTENT_REVIEW_DIR || fileURLToPath(new URL('../../docs/content-review/', import.meta.url));

/** index.md `sheet:` → track and the sheet tab name Apps Script opens. */
const SHEETS = {
  'Track 1_history': { track: 'T1', tab: 'Track 1_history' },
  'Track 2_discussion': { track: 'T2', tab: 'Track 2_discussion' },
  'TL;DR 分頁': { track: 'TLDR', tab: 'site_tldr' },
  site_tldr: { track: 'TLDR', tab: 'site_tldr' },
};
const SIGNOFF_TRACKS = ['T1']; // 076 D-4: only T1 has signoff columns.

// Same rule as REVIEW_SIGNOFF_REF_PATTERN in scripts/apps-script/approval-workflow.gs.
const SIGNOFF_REF_PATTERN = /^review briefing:[0-9a-f]{32} v[1-9][0-9]* ann:[A-Za-z0-9:_-]+(,[A-Za-z0-9:_-]+)*$/;
export function isReviewSignoffRef(ref) {
  const text = String(ref ?? '');
  return SIGNOFF_REF_PATTERN.test(text) && !/http/i.test(text) && !text.includes('/r/') && !text.includes('#');
}

const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const normRev = (rev) => String(rev ?? '').trim().replace(/^sha256:/, '');
/** Remove anything that looks like a link before a message is printed or saved. */
export const scrub = (text) => String(text ?? '').replace(/https?:\/\/\S+/gi, '<連結>').replace(/\/r\/[A-Za-z0-9_-]+/g, '<連結>');

// ---------------------------------------------------------------------------
// Review page and comments
// ---------------------------------------------------------------------------

/** `##` sections of a review page: [{ heading, start, end }] (character offsets in the page). */
export function pageSections(page) {
  const sections = [];
  const re = /^## (.+)$/gm;
  let m;
  while ((m = re.exec(page)) !== null) sections.push({ heading: m[1].trim(), start: m.index, end: page.length });
  sections.forEach((s, i) => {
    const next = i + 1 < sections.length ? sections[i + 1].start : page.length;
    const rule = page.indexOf('\n---\n', s.start);
    s.end = rule >= 0 && rule < next ? rule : next;
  });
  return sections;
}

/**
 * Flatten `feedback --json` into annotations. The CLI shape is not documented beyond `results[]` and
 * `results[].annotations[]` (design 第一節 R5); anything unrecognised is dropped, which can only make an
 * article fail X3, never pass it.
 */
export function collectAnnotations(feedback) {
  const out = new Map();
  for (const result of Array.isArray(feedback?.results) ? feedback.results : []) {
    for (const a of Array.isArray(result?.annotations) ? result.annotations : []) {
      if (!a || typeof a !== 'object') continue;
      const selector = Array.isArray(a.selectors) ? a.selectors.find((s) => s && typeof s.exact === 'string') : null;
      const anchor = selector ?? (a.anchor && typeof a.anchor.exact === 'string' ? a.anchor : null);
      const id = typeof a.id === 'string' ? a.id : '';
      const entry = {
        id,
        by: typeof a.by === 'string' ? a.by : '',
        kind: typeof a.kind === 'string' ? a.kind : '',
        body: typeof a.body === 'string' ? a.body : '',
        briefing: typeof a.briefing === 'string' ? a.briefing : (typeof result.briefing === 'string' ? result.briefing : ''),
        earlierVersion: Boolean(a.earlierVersion),
        exact: anchor ? anchor.exact : (typeof a.quote === 'string' ? a.quote : ''),
        prefix: anchor && typeof anchor.prefix === 'string' ? anchor.prefix : '',
        suffix: anchor && typeof anchor.suffix === 'string' ? anchor.suffix : '',
      };
      out.set(id || `#${out.size}`, entry);
    }
  }
  return [...out.values()];
}

/** Which section a comment is anchored to: the heading itself, or a passage found once inside one section. */
export function locate(annotation, page, sections) {
  const exact = String(annotation.exact ?? '').trim();
  if (exact === '') return null;
  const byHeading = sections.filter((s) => s.heading === exact);
  if (byHeading.length === 1) return byHeading[0];
  let hits = [];
  for (let at = page.indexOf(exact); at >= 0; at = page.indexOf(exact, at + 1)) hits.push(at);
  if (hits.length > 1 && (annotation.prefix || annotation.suffix)) {
    hits = hits.filter((at) => page.slice(0, at).endsWith(annotation.prefix) && page.slice(at + exact.length).startsWith(annotation.suffix));
  }
  if (hits.length !== 1) return null;
  return sections.find((s) => hits[0] >= s.start && hits[0] + exact.length <= s.end) ?? null;
}

const isApprovedBody = (body) => String(body).trim().toLowerCase() === 'approved';

/**
 * Sign-off per section (X3). A comment counts when: kind is `comment`; the body is `approved` (any case,
 * surrounding space ignored); it belongs to the current briefing and not an earlier version; its author is a
 * `person:` other than the owner; it has an id to cite; and it is anchored to that section.
 */
export function sectionSignoffs({ page, annotations, briefing, owner }) {
  const sections = pageSections(page);
  const notes = [];
  const rows = sections.map((s) => ({ heading: s.heading, annotationIds: [], signerNames: [], earlierVersion: [] }));
  for (const a of annotations) {
    if (a.kind !== 'comment' || !isApprovedBody(a.body)) continue;
    const label = a.id || '（沒有 id）';
    const section = locate(a, page, sections);
    const row = section ? rows[sections.indexOf(section)] : null;
    if (a.earlierVersion || a.briefing !== briefing) {
      if (row) row.earlierVersion.push(label);
      else notes.push(`舊版簽核 ${label}：無法定位，不採計`);
      continue;
    }
    if (!a.by.startsWith('person:')) { notes.push(`${label} 不是 person: 留言，不採計`); continue; }
    if (owner && a.by === owner) { notes.push(`${label} 是 owner 自己的 approved，不算老師簽核`); continue; }
    if (!a.id) { notes.push('一則 approved 沒有 annotation id，無法引用，不採計'); continue; }
    if (!row) { notes.push(`${label} 無法定位到任何一節，交 owner 判斷`); continue; }
    if (!row.annotationIds.includes(a.id)) row.annotationIds.push(a.id);
    const name = a.by.slice('person:'.length);
    if (!row.signerNames.includes(name)) row.signerNames.push(name);
  }
  return { sections: rows, notes };
}

const isBindingYes = (binding) => binding === true || /^yes\b/i.test(String(binding ?? ''));

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

function refusal(code, message) {
  return { code, message: scrub(message) };
}

/** Check one article. Returns the plan entry; `refusals` empty means it may be written. */
export async function planArticle(id, deps, cache = new Map()) {
  const refusals = [];
  const notes = [];
  const entry = {
    id, sheet: '', rows: [], briefing: '', version: '', rev: '', decisionAt: '',
    sections: [], signoffBy: '', signoffRef: '', notes, refusals,
  };
  const indexPath = join(deps.dir, id, 'index.md');
  if (!existsSync(indexPath)) { refusals.push(refusal('X5', '沒有 index.md')); return entry; }
  const fm = readFrontmatter(readFileSync(indexPath, 'utf8'));
  const sheet = SHEETS[fm.sheet];
  if (!sheet) { refusals.push(refusal('X9', `index.md 的 sheet「${fm.sheet ?? ''}」不是可寫回的分頁`)); return entry; }
  entry.sheet = sheet.tab;
  entry.briefing = fm['review-briefing'] ?? '';
  entry.version = String(fm['review-version'] ?? '');
  entry.rev = fm['review-rev'] ?? '';

  // X2: the local page is the page the owner saw.
  const pagePath = join(deps.dir, id, `${id}.md`);
  const page = existsSync(pagePath) ? readFileSync(pagePath, 'utf8') : null;
  if (page === null) refusals.push(refusal('X2', `沒有審閱頁 ${id}/${id}.md`));
  else if (normRev(entry.rev) === '' || sha256(page) !== normRev(entry.rev)) refusals.push(refusal('X2', '本機審閱頁的 sha256 不等於 review-rev'));

  // X1 / X2: the owner's binding approve of this briefing and this rev.
  const url = deps.links[id]?.['review-url'];
  let owner = '';
  let annotations = [];
  if (!url) {
    refusals.push(refusal('X1', 'links.local.json 沒有這篇的連結，讀不到決定'));
  } else if (!/^briefing:[0-9a-f]{32}$/.test(entry.briefing)) {
    refusals.push(refusal('X1', 'index.md 沒有有效的 review-briefing'));
  } else {
    let decision;
    try {
      decision = await deps.relay.decision(url, entry.briefing);
    } catch (error) {
      decision = { code: -1, stderr: error.message };
    }
    if (decision.code !== 0) {
      const why = { 3: '沒有 owner 決定', 4: '連結已撤回或過期', 5: '這個 briefing 已被新版取代' }[decision.code];
      refusals.push(why ? refusal('X1', why) : refusal('X12', `讀取決定失敗（結束碼 ${decision.code}）：${decision.stderr ?? ''}`.trim()));
    } else {
      const result = decision.json?.result ?? {};
      const value = result.resolution?.decision ?? result.decision ?? '';
      owner = typeof result.actor === 'string' ? result.actor : '';
      if (value !== 'approve') refusals.push(refusal('X1', `owner 決定是「${value || '空白'}」，不是 approve`));
      if (result.briefing !== entry.briefing) refusals.push(refusal('X1', '決定的 briefing 不是 review-briefing'));
      if (normRev(result.artifact?.rev) !== normRev(entry.rev) || normRev(entry.rev) === '') {
        refusals.push(refusal('X2', 'result.artifact.rev 不等於 review-rev'));
      }
      const at = result.at ?? result.resolution?.at ?? '';
      entry.decisionAt = ISO_UTC.test(at) ? at : '';
    }
    let feedback;
    try {
      feedback = await deps.relay.feedback(url);
    } catch (error) {
      refusals.push(refusal('X12', `讀取留言失敗：${error.message}`));
    }
    if (feedback) {
      const decisions = (Array.isArray(feedback.results) ? feedback.results : [])
        .filter((r) => r && r.resolution && r.briefing === entry.briefing);
      if (decisions.length > 0 && !decisions.some((r) => isBindingYes(r.binding))) {
        refusals.push(refusal('X1', 'feedback 顯示這個決定 binding: no'));
      }
      annotations = collectAnnotations(feedback);
    }
  }

  // X3 / X4: every section signed; signer identity is the owner's to confirm (phase 1).
  if (page !== null) {
    const signed = sectionSignoffs({ page, annotations, briefing: entry.briefing, owner });
    entry.sections = signed.sections;
    notes.push(...signed.notes);
    if (signed.sections.length === 0) refusals.push(refusal('X3', '審閱頁沒有任何 ## 節'));
    for (const s of signed.sections) {
      if (s.annotationIds.length === 0) refusals.push(refusal('X3', `節「${s.heading}」沒有採計的 approved`));
    }
  }
  if (SIGNOFF_TRACKS.includes(sheet.track) && refusals.every((r) => r.code !== 'X3')) {
    const names = [...new Set(entry.sections.flatMap((s) => s.signerNames))];
    const labels = [];
    for (const name of names) {
      const label = deps.signers[name];
      if (typeof label !== 'string' || label.trim() === '') refusals.push(refusal('X10', `簽核者「${name}」在 ${SIGNERS_FILE} 沒有老師代稱`));
      else if (!labels.includes(label.trim())) labels.push(label.trim());
    }
    entry.signoffBy = labels.join('、');
    const ids = [...new Set(entry.sections.flatMap((s) => s.annotationIds))];
    entry.signoffRef = `review ${entry.briefing} v${entry.version} ann:${ids.join(',')}`;
    if (!isReviewSignoffRef(entry.signoffRef)) refusals.push(refusal('X10', 'signoff_ref 格式不符，或含連結'));
  }

  // X5 / X6 / X7 / X8 / X9: the sheet rows still hold what the page was made from.
  const recorded = parseSheetFingerprint(fm['sheet-fingerprint']);
  if (!recorded) {
    refusals.push(refusal('X5', 'index.md 沒有有效的 sheet-fingerprint（舊版審閱頁，先重新產生並 revise）'));
    return entry;
  }
  const codes = page === null ? null : pageShortCodes(page);
  const expectedCodes = recorded.map(([key, fp]) => [key, fingerprintShortCode(fp)]);
  if (page !== null && JSON.stringify(codes) !== JSON.stringify(expectedCodes)) {
    refusals.push(refusal('X5', '審閱頁的版本短碼與 sheet-fingerprint 不符'));
  }
  if (!cache.has(sheet.track)) cache.set(sheet.track, deps.csv(sheet.track));
  const fetched = await cache.get(sheet.track);
  if (!fetched.ok) { refusals.push(refusal(fetched.code, fetched.message)); return entry; }
  const current = fingerprintsFromCsv(fetched.csv, sheet.track);
  if (!current.ok) { refusals.push(refusal('X8', `標題解析失敗：${current.errors.join('；')}`)); return entry; }
  const wantedKeys = sheet.track === 'TLDR' ? recorded.map(([key]) => key) : [id];
  if (sheet.track === 'TLDR') {
    const now = [...current.rows.keys()].sort();
    if (JSON.stringify(now) !== JSON.stringify([...wantedKeys].sort())) {
      refusals.push(refusal('X6', `site_tldr 的列（order ${now.join('、')}）與審閱頁產生時（order ${wantedKeys.join('、')}）不同`));
      return entry;
    }
  } else if (recorded.length !== 1 || recorded[0][0] !== null) {
    refusals.push(refusal('X5', 'sheet-fingerprint 的格式不適用這個分頁'));
    return entry;
  }
  recorded.forEach(([key, fp], i) => {
    const rowKey = wantedKeys[i];
    const row = current.rows.get(rowKey);
    if (!row) refusals.push(refusal('X9', `試算表找不到 ${sheet.track === 'TLDR' ? 'order' : 'id'}「${rowKey}」`));
    else if (row.count > 1) refusals.push(refusal('X9', `「${rowKey}」在試算表出現 ${row.count} 次`));
    else if (row.error) refusals.push(refusal('X6', `「${rowKey}」無法計算指紋：${row.error}`));
    else if (row.fingerprint !== fp) {
      refusals.push(refusal('X6', `「${rowKey}」在審閱頁產生後被改過（產生時 ${fingerprintShortCode(fp)}，現在 ${fingerprintShortCode(row.fingerprint)}）`));
    } else entry.rows.push({ key: rowKey, fingerprint: fp });
  });
  if (refusals.some((r) => ['X6', 'X9'].includes(r.code))) entry.rows = [];
  return entry;
}

export const planIdOf = (articles) => sha256(JSON.stringify(articles)).slice(0, 8);

export async function buildPlan(ids, deps) {
  const cache = new Map();
  const articles = [];
  for (const id of ids) articles.push(await planArticle(id, deps, cache));
  return { planId: planIdOf(articles), createdAt: deps.now(), articles, applied: [] };
}

export function formatPlan(plan) {
  const ok = plan.articles.filter((a) => a.refusals.length === 0);
  const no = plan.articles.filter((a) => a.refusals.length > 0);
  const lines = [`寫回計畫 ${plan.planId}（${plan.createdAt}）`, '', `可寫入 ${ok.length} 篇：`];
  for (const a of ok) {
    const codes = a.rows.map((r) => (a.sheet === 'site_tldr' ? `order ${r.key} ` : '') + fingerprintShortCode(r.fingerprint)).join('、');
    lines.push(`  ${a.id}  ${a.sheet}  版本 ${codes}  ${a.briefing} v${a.version}`);
    for (const s of a.sections) {
      lines.push(`      ${s.heading}：${s.signerNames.join('、')}（${s.annotationIds.join(', ')}）待 owner 確認已登入${s.earlierVersion.length ? `；另有舊版簽核 ${s.earlierVersion.length} 則（不採計）` : ''}`);
    }
    if (a.signoffBy) lines.push(`      signoff_by 建議：${a.signoffBy}`);
    for (const n of a.notes) lines.push(`      註：${n}`);
  }
  lines.push('', `不寫入 ${no.length} 篇：`);
  for (const a of no) {
    lines.push(`  ${a.id}`);
    for (const r of a.refusals) lines.push(`      ${r.code} ${r.message}`);
    for (const n of a.notes) lines.push(`      註：${n}`);
  }
  lines.push(
    '',
    '請 owner 在 Review 頁面看全部留言，確認上列簽核者都顯示「Signed-in person」。',
    `確認後回覆「同意寫入 ${plan.planId}」。要排除某幾篇，回覆「同意寫入 ${plan.planId}，排除 h3、h5」。`,
  );
  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Apply and undo
// ---------------------------------------------------------------------------

/** The owner's reply: 「同意寫入 <plan-id>」, optionally 「排除 <id>、<id>」. Returns null when it names no plan. */
export function parseConsent(text) {
  const m = String(text ?? '').match(/同意寫入\s*([0-9a-f]{8})(?![0-9a-f])/);
  if (!m) return null;
  const ex = String(text).slice(m.index + m[0].length).match(/排除\s*([^。\n]+)/);
  const excluded = ex ? ex[1].split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean) : [];
  return { planId: m[1], excluded };
}

function readPlan(dir) {
  const file = join(dir, PLAN_FILE);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}

function savePlan(dir, plan) {
  writeFileSync(join(dir, PLAN_FILE), `${JSON.stringify(plan, null, 2)}\n`);
}

const compactTime = (iso) => iso.replace(/[-:]/g, '').replace(/\.\d+/, '');

/** One line under `## Review record`. No email, no Review display name, no share link. */
function appendRecord(dir, id, line) {
  const file = join(dir, id, 'index.md');
  if (!existsSync(file)) return;
  const text = readFileSync(file, 'utf8');
  appendFileSync(file, `${text.endsWith('\n') ? '' : '\n'}${scrub(line)}\n`);
}

/**
 * Returns { planId, dryRun, written: [{ id, batchId }], refused: [{ id, code, message }], excluded: [id] }.
 * Throws (writes nothing) when the plan or the consent does not match (X13).
 */
export async function applyPlan(planId, { consent, dryRun = false }, deps) {
  const plan = readPlan(deps.dir);
  if (!plan) throw Object.assign(new Error(`沒有計畫檔 ${PLAN_FILE}。先執行 plan。`), { code: 'X13' });
  if (plan.planId !== planId) throw Object.assign(new Error(`計畫檔的編號是 ${plan.planId}，不是 ${planId}。`), { code: 'X13' });
  if (planIdOf(plan.articles) !== planId) throw Object.assign(new Error('計畫檔內容與計畫編號不符（檔案被改過）。'), { code: 'X13' });
  const agreed = dryRun ? { planId, excluded: [] } : parseConsent(consent);
  if (!agreed || agreed.planId !== planId) {
    throw Object.assign(new Error(`owner 的同意沒有點名計畫編號 ${planId}。沒有寫入任何一篇。`), { code: 'X13' });
  }
  const applied = new Set((plan.applied ?? []).map((a) => a.id));
  const out = { planId, dryRun, written: [], refused: [], excluded: [] };
  const candidates = [];
  for (const article of plan.articles) {
    if (article.refusals.length > 0) out.refused.push({ id: article.id, ...article.refusals[0] });
    else if (agreed.excluded.includes(article.id)) out.excluded.push(article.id);
    else if (applied.has(article.id)) out.refused.push({ id: article.id, code: 'X13', message: '這個計畫已寫入過這一篇' });
    else candidates.push(article);
  }
  const cache = new Map();
  for (const article of candidates) {
    const fresh = await planArticle(article.id, deps, cache);
    if (fresh.refusals.length > 0) {
      out.refused.push({ id: article.id, ...fresh.refusals[0] });
      continue;
    }
    if (JSON.stringify(fresh) !== JSON.stringify(article)) {
      out.refused.push({ id: article.id, code: 'X13', message: '重新檢查的結果與計畫不同（例如有新留言或決定改變）。重新執行 plan。' });
      continue;
    }
    const at = deps.now();
    const batchId = `wb-${planId}-${article.id}-${compactTime(at)}`;
    const request = {
      batchId,
      dryRun,
      sheet: article.sheet,
      rows: article.rows,
      signoff: article.signoffRef ? { by: article.signoffBy, ref: article.signoffRef } : null,
      source: { briefing: article.briefing, version: article.version, rev: article.rev, decisionAt: article.decisionAt },
    };
    let response;
    try {
      response = await deps.appsScript('approveRowsFromReview', request);
    } catch (error) {
      out.refused.push({ id: article.id, code: 'X12', message: scrub(error.message) });
      continue;
    }
    if (!response || response.ok !== true) {
      out.refused.push({ id: article.id, code: response?.refused?.code ?? 'X12', message: scrub(response?.refused?.message ?? '回應格式不符') });
      continue;
    }
    out.written.push({ id: article.id, batchId, fields: Object.keys(response.written?.[0]?.fields ?? {}) });
    if (dryRun) continue;
    plan.applied = [...(plan.applied ?? []), { id: article.id, batchId, at }];
    savePlan(deps.dir, plan);
    const codes = article.rows.map((r) => (article.sheet === 'site_tldr' ? `order ${r.key} ` : '') + fingerprintShortCode(r.fingerprint)).join('、');
    const anns = [...new Set(article.sections.flatMap((s) => s.annotationIds))].join(', ');
    appendRecord(deps.dir, article.id, `- ${at} — 寫回試算表 \`${article.sheet}\`：批次 \`${batchId}\`，版本 ${codes}，各節 approved ${anns}${article.signoffBy ? `，signoff_by ${article.signoffBy}` : ''}。owner 同意計畫 ${planId}。`);
  }
  return out;
}

export async function undoBatch(batchId, deps) {
  const response = await deps.appsScript('undoReviewWriteback', { batchId });
  if (response?.ok === true) {
    const id = batchId.match(/^wb-[0-9a-f]{8}-(.+)-\d{8}T\d{6}Z$/)?.[1];
    if (id) {
      appendRecord(deps.dir, id, `- ${deps.now()} — 退回寫回批次 \`${batchId}\`：還原 ${response.restored.length} 格，未還原 ${response.skipped.length} 格（寫入後已被改過）。`);
    }
  }
  return response;
}

// ---------------------------------------------------------------------------
// Default dependencies (real CLI tools). Tests replace all of them.
// ---------------------------------------------------------------------------

function run(bin, args) {
  return new Promise((resolve) => {
    execFile(bin, args, { maxBuffer: 32 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
      resolve({ code, stdout, stderr: scrub(stderr).trim().split('\n').slice(-1)[0] ?? '' });
    });
  });
}

export function defaultDeps(dir = DEFAULT_DIR, { fetchIO } = {}) {
  const relayBin = process.env.REVIEW_RELAY_BIN || 'subspace-relay-client';
  const linksFile = join(dir, 'links.local.json');
  const signersFile = join(dir, SIGNERS_FILE);
  return {
    dir,
    now: () => new Date().toISOString(),
    links: existsSync(linksFile) ? JSON.parse(readFileSync(linksFile, 'utf8')) : {},
    signers: existsSync(signersFile) ? JSON.parse(readFileSync(signersFile, 'utf8')) : {},
    relay: {
      async decision(url, briefing) {
        const r = await run(relayBin, ['decision', url, '--briefing', briefing, '--timeout', '10s']);
        return { code: r.code, stderr: r.stderr, json: r.code === 0 ? JSON.parse(r.stdout) : null };
      },
      async feedback(url) {
        const r = await run(relayBin, ['feedback', url, '--json']);
        if (r.code !== 0) throw new Error(`結束碼 ${r.code}：${r.stderr}`);
        return JSON.parse(r.stdout);
      },
    },
    async csv(trackName) {
      const track = TRACKS[trackName];
      const errors = [];
      let url;
      try { url = envUrl(track.env); } catch (error) { return { ok: false, code: 'X12', message: error.message }; }
      const csv = await fetchSettledCSV({ group: track.group, url }, errors, ...(fetchIO ? [fetchIO] : []));
      if (csv !== null) return { ok: true, csv };
      const code = errors.some((e) => e.key === '快照') ? 'X7' : 'X12';
      return { ok: false, code, message: scrub(errors.map((e) => e.message).join('；')) };
    },
    // Apps Script API executable, run as the signed-in owner (`gws auth login`).
    async appsScript(fn, request) {
      let scriptId;
      try { scriptId = envUrl('REVIEW_WRITEBACK_SCRIPT_ID'); } catch { throw new Error('REVIEW_WRITEBACK_SCRIPT_ID 沒有設定（.env.local）。'); }
      const r = await run(process.env.REVIEW_GWS_BIN || 'gws', [
        'script', 'scripts', 'run',
        '--params', JSON.stringify({ scriptId }),
        '--json', JSON.stringify({ function: fn, parameters: [request], devMode: false }),
      ]);
      let json;
      try { json = JSON.parse(r.stdout); } catch { throw new Error(`gws 結束碼 ${r.code}：${r.stderr}`); }
      if (json.error) {
        const detail = json.error.details?.find((d) => d.errorMessage)?.errorMessage ?? json.error.message ?? '';
        throw new Error(`Apps Script API 錯誤：${detail}`);
      }
      return json.response?.result;
    },
  };
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

function approvedIds(dir) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(join(dir, d.name, 'index.md')))
    .filter((d) => readFrontmatter(readFileSync(join(dir, d.name, 'index.md'), 'utf8'))['owner-decision'] === 'approve')
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const USAGE = `usage:
  writeback.mjs plan <row-id>... | --approved
  writeback.mjs apply <plan-id> --consent "<owner 的回覆>" | --dry-run
  writeback.mjs undo <batch-id>`;

export async function main(argv, deps = defaultDeps(), print = (s) => console.log(s)) {
  const [command, ...rest] = argv;
  if (command === 'plan') {
    const ids = rest.includes('--approved') ? approvedIds(deps.dir) : rest;
    if (ids.length === 0) { print(USAGE); return 2; }
    const plan = await buildPlan(ids, deps);
    savePlan(deps.dir, plan);
    print(formatPlan(plan));
    return 0;
  }
  if (command === 'apply') {
    const planId = rest[0];
    const dryRun = rest.includes('--dry-run');
    const at = rest.indexOf('--consent');
    const consent = at >= 0 ? rest[at + 1] : '';
    if (!planId || (!dryRun && !consent)) { print(USAGE); return 2; }
    let out;
    try {
      out = await applyPlan(planId, { consent, dryRun }, deps);
    } catch (error) {
      print(`${error.code ?? 'X12'} ${scrub(error.message)}`);
      return 1;
    }
    print(`${dryRun ? '乾跑（沒有寫入任何格）' : '寫入'}計畫 ${planId}：${dryRun ? '可寫入' : '已寫入'} ${out.written.length} 篇，拒絕 ${out.refused.length} 篇，排除 ${out.excluded.length} 篇。`);
    for (const w of out.written) print(`  ${dryRun ? '可寫入' : '已寫入'}  ${w.id}  批次 ${w.batchId}  欄位 ${w.fields.join(', ')}`);
    for (const r of out.refused) print(`  拒絕  ${r.id}  ${r.code} ${r.message}`);
    for (const id of out.excluded) print(`  排除  ${id}`);
    return out.refused.length > 0 ? 1 : 0;
  }
  if (command === 'undo') {
    if (!rest[0]) { print(USAGE); return 2; }
    let response;
    try {
      response = await undoBatch(rest[0], deps);
    } catch (error) {
      print(`X12 ${scrub(error.message)}`);
      return 1;
    }
    if (response?.ok !== true) {
      print(`${response?.refused?.code ?? 'X12'} ${scrub(response?.refused?.message ?? '回應格式不符')}`);
      return 1;
    }
    print(`退回批次 ${rest[0]}：還原 ${response.restored.length} 格，未還原 ${response.skipped.length} 格。`);
    for (const s of response.skipped) print(`  未還原  ${s.key} ${s.field}：${scrub(s.reason)}`);
    for (const s of response.status) print(`  ${s.key} 目前 status：${s.status || '空白'}`);
    return 0;
  }
  print(USAGE);
  return 2;
}

const self = fileURLToPath(import.meta.url);
let invoked = '';
try { invoked = process.argv[1] ? realpathSync(process.argv[1]) : ''; } catch { invoked = ''; }
if (invoked === realpathSync(self)) {
  process.exitCode = await main(process.argv.slice(2));
}
