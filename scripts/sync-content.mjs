import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fingerprintPublishedRow, PUBLISHED_FIELDS, SHEET_KEYS } from './content-fingerprint.mjs';
import { VERIFIED_CASE_REFS } from '../src/data/verified-case-refs.mjs';
import { formatSignoffSummary, SIGNOFF_COLUMNS, summarizeSignoffs } from './teacher-signoff.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

/**
 * 內容同步。從 SSOT 試算表的三個分頁讀取，驗證通過後才寫入 src/data/。
 *
 * 規格見 docs/content-pipeline/design.md：
 *   第二節 欄位定義與標題解析規則
 *   第四節 檢查機制
 *   第六節 不變式
 *
 * 兩條不可違反的規則：
 *   1. 驗證失敗即整份中止，一個檔案都不寫。不可以跳過壞的列只寫好的列。（不變式 #3）
 *   2. 部署不執行同步。package.json 的 build 不含本程式。要同步要有人手動執行。（不變式 #1）
 *
 * 執行方式：npm run sync-content
 *
 * 三個環境變數指向 SSOT 試算表的發布 CSV 網址。
 * 網址不寫進 repo —— 那個網址等於整份試算表的公開讀取入口。
 */
const CONFIG = {
  TRACK_1_CSV: process.env.TRACK_1_CSV_URL || '',
  TRACK_2_CSV: process.env.TRACK_2_CSV_URL || '',
  SITE_TLDR_CSV: process.env.SITE_TLDR_CSV_URL || '',
  OUTPUT_DIR: process.env.CONTENT_OUTPUT_DIR || path.join(__dirname, '../src/data'),
  // 只供測試縮短重抓等待。無效值一律當成 1：寧可多等，不可少等。
  RETRY_DELAY_SCALE: retryDelayScale(process.env.CONTENT_SYNC_RETRY_DELAY_SCALE),
};

function retryDelayScale(raw) {
  const scale = raw === undefined || raw.trim() === '' ? 1 : Number(raw);
  return Number.isFinite(scale) && scale >= 0 ? scale : 1;
}

/**
 * 欄位標題的分隔符。標題可以在欄位名稱後面接中文說明，例如
 * `id (給系統看的編號)`。程式以「最長前綴比對」解析，見 resolveHeader。
 *
 * `_` 不是分隔符。它是欄位名稱的一部分（`ruling_id`）。
 * 把 `_` 當分隔符會讓打錯的 `ruling_di` 被誤認成 `ruling`，那正是要擋的情況。
 */
const HEADER_SEPARATORS = new Set([' ', '\t', '(', '（', '[', '［', '{', '｛', '-', '–', '—', ':', '：', '/', '｜', '|', ',', '，']);

/**
 * vibe 的允許清單。
 *
 * design.md 第七節記載：最終分類清單是內容決定，編輯台尚未決定。
 * 這份清單取自目前已發布的 discussions.json 實際值。
 * 試算表出現清單以外的值時，同步會中止並指名該值 —— 這是刻意的，
 * 讓新分類經過一次人為確認，而不是靜默進入網站。
 * 編輯台決定最終清單後，改這個常數，並同步設定試算表的下拉選單。
 */
const ALLOWED_VIBES = [
  '🔥 公民必讀',
  '🌍 國際視角',
  '💬 正反交鋒',
  '📖 深度解析',
  '📣 懶人入門',
  '🎯 精準短評',
  '🔭 他山之石',
  '💡 腦袋升級',
  '🔥 戰火猛烈',
];

/**
 * stance 的允許清單。值域與定義見 feature 019 第三節 3.1。
 *
 * 三個值是論點取向，不是陣營。不得加入政黨名、陣營名或評價性用語
 * （_archive/015-opposing-views-integration.md:62）。
 * 改這個常數時，同步設定試算表的下拉選單。
 */
const ALLOWED_STANCES = ['支持', '質疑', '中立分析'];

/**
 * 佔位與測試字串。見 AGENTS.md「不要把設計文件裡的範例當成真實內容」。
 * `test test test` 與 `某學者，某大學法律系` 都真的上線過。
 *
 * 不收單獨的 `test`。latest、protest、contest 等正常字詞都含有它，會誤判。
 */
const PLACEHOLDER_PATTERNS = [
  'test test',
  'lorem ipsum',
  '某學者',
  '某大學法律系',
  '快速了解最新判決的5個重點',
];

/**
 * 欄位定義。
 *   column: required —— 試算表必須有這一欄，沒有就中止
 *   value:  required —— 已核可的列，這一欄不可空白
 *
 * 審核欄位都必須存在。少一欄就無法證明核可綁定目前內容，必須 fail closed。
 */
const APPROVAL_COLUMNS = [
  { field: 'status', aliases: ['status'], column: 'required', value: 'optional' },
  { field: 'review_decision', aliases: ['review_decision', 'review decision'], column: 'required', value: 'optional' },
  { field: 'review_fingerprint', aliases: ['review_fingerprint', 'review fingerprint'], column: 'required', value: 'optional' },
  { field: 'approved_by', aliases: ['approved_by', 'approved by'], column: 'required', value: 'optional' },
  { field: 'approved_at', aliases: ['approved_at', 'approved at'], column: 'required', value: 'optional' },
  { field: 'approved_fingerprint', aliases: ['approved_fingerprint', 'approved fingerprint'], column: 'required', value: 'optional' },
  { field: 'current_fingerprint', aliases: ['current_fingerprint', 'current fingerprint'], column: 'required', value: 'optional' },
  { field: 'reject_reason', aliases: ['reject_reason', 'reject reason'], column: 'required', value: 'optional' },
];

const TRACK_1_COLUMNS = [
  { field: 'id', aliases: ['id'], column: 'required', value: 'required' },
  { field: 'category', aliases: ['category'], column: 'required', value: 'required' },
  { field: 'year', aliases: ['year'], column: 'required', value: 'required' },
  { field: 'ruling_id', aliases: ['ruling_id', 'ruling id'], column: 'required', value: 'required' },
  { field: 'ruling', aliases: ['ruling'], column: 'required', value: 'required' },
  { field: 'content', aliases: ['content'], column: 'required', value: 'required' },
  { field: 'title', aliases: ['title'], column: 'required', value: 'required' },
  { field: 'chapter', aliases: ['chapter'], column: 'optional', value: 'optional' },
  { field: 'handwriting', aliases: ['handwriting'], column: 'optional', value: 'optional' },
  { field: 'image_url', aliases: ['image_url', 'image url'], column: 'optional', value: 'optional' },
  // 老師簽核三欄（feature 076）。選填，不寫進 history.json，不參與指紋。
  ...SIGNOFF_COLUMNS,
  ...APPROVAL_COLUMNS,
];

const TRACK_2_COLUMNS = [
  { field: 'id', aliases: ['id'], column: 'required', value: 'required' },
  { field: 'category', aliases: ['category'], column: 'required', value: 'required' },
  { field: 'title', aliases: ['title'], column: 'required', value: 'required' },
  { field: 'author', aliases: ['author'], column: 'required', value: 'required' },
  { field: 'year', aliases: ['year'], column: 'required', value: 'required' },
  { field: 'link', aliases: ['link'], column: 'required', value: 'required' },
  { field: 'abstract', aliases: ['abstract'], column: 'required', value: 'required' },
  { field: 'vibe', aliases: ['vibe'], column: 'required', value: 'required' },
  { field: 'owl_comment', aliases: ['owl comment', 'owl_comment'], column: 'optional', value: 'optional' },
  { field: 'owl_depth_comment', aliases: ['owl depth comment', 'owl_depth_comment'], column: 'optional', value: 'optional' },
  { field: 'views', aliases: ['views'], column: 'optional', value: 'optional' },
  { field: 'sticky', aliases: ['sticky'], column: 'optional', value: 'optional' },
  { field: 'full_content', aliases: ['full content', 'full_content'], column: 'optional', value: 'optional' },
  // 兩欄 column: 'optional'：試算表還沒建這兩欄時，同步不可中止（feature 064 第五節階段一）。
  { field: 'case_ref', aliases: ['case_ref', 'case ref'], column: 'optional', value: 'optional' },
  { field: 'stance', aliases: ['stance'], column: 'optional', value: 'optional' },
  ...APPROVAL_COLUMNS,
];

const SITE_TLDR_COLUMNS = [
  { field: 'order', aliases: ['order'], column: 'required', value: 'required' },
  { field: 'text', aliases: ['text'], column: 'required', value: 'required' },
  // label 只有 order ≥ 1 用得到。order 0 的 label 沒有意義，另行檢查。
  { field: 'label', aliases: ['label'], column: 'required', value: 'optional' },
  // link 只有 order 0 用得到。order 0 的 link 必須是合法網址，另行檢查。
  { field: 'link', aliases: ['link'], column: 'required', value: 'optional' },
  ...APPROVAL_COLUMNS,
];

const TRACK_1 = 'Track 1';
const TRACK_2 = 'Track 2';
const SITE_TLDR = 'site_tldr';
const SETTINGS = '設定';
const GROUP_ORDER = [SETTINGS, TRACK_1, TRACK_2, SITE_TLDR];

/**
 * Robust CSV parser that handles newlines and commas within quotes.
 *
 * 這個掃描迴圈維持原樣。design.md 第二節的實測是用它跑的，換掉就等於實測作廢。
 * 只改了回傳值：原本直接組成以標題字串為鍵的物件，會讓重複標題無聲互相覆蓋。
 * 現在回傳原始列，由 buildColumnMap 負責解析標題並擋下重複。
 */
function parseCSVRows(csv) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i];
    const nextChar = csv[i + 1];

    if (inQuotes) {
      if (char === '"') {
        if (nextChar === '"') {
          currentField += '"';
          i++; // skip next quote
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
    } else {
      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField.trim());
        currentField = '';
      } else if (char === '\n' || char === '\r') {
        if (currentField !== '' || currentRow.length > 0) {
          currentRow.push(currentField.trim());
          rows.push(currentRow);
          currentRow = [];
          currentField = '';
        }
        if (char === '\r' && nextChar === '\n') {
          i++; // skip \n
        }
      } else {
        currentField += char;
      }
    }
  }

  // Handle last field if file doesn't end with newline
  if (currentField !== '' || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    rows.push(currentRow);
  }

  return rows;
}

// ---------------------------------------------------------------------------
// 錯誤蒐集
// ---------------------------------------------------------------------------

/**
 * 一次蒐集所有錯誤再一起回報。
 * 遇到第一個錯誤就停，編輯要改三輪才知道有三個問題。
 */
function addError(errors, group, key, message) {
  errors.push({ group, key, message });
}

/** 錯誤訊息裡的值要指得出來，但不能長到把訊息淹掉。 */
function trunc(value, max = 40) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 一列在錯誤訊息裡叫什麼。有 id 用 id，沒有就用 CSV 的列號。 */
function rowKey(record, keyField = 'id') {
  const value = (record[keyField] || '').trim();
  return value !== '' ? value : `第 ${record.line} 列`;
}

function report(errors) {
  console.error('❌ 驗證失敗，未寫入任何檔案：');
  console.error('');
  const groups = [...new Set(errors.map(e => e.group))]
    .sort((a, b) => GROUP_ORDER.indexOf(a) - GROUP_ORDER.indexOf(b));
  const width = Math.max(...errors.map(e => e.key.length));
  for (const group of groups) {
    console.error(`  ${group}`);
    for (const error of errors.filter(e => e.group === group)) {
      console.error(`    ${error.key.padEnd(width)}  ${error.message}`);
    }
  }
  console.error('');
  if (errors.every(e => e.key === SNAPSHOT_KEY)) {
    console.error(`共 ${errors.length} 項錯誤。試算表的發布版還沒就緒，不是內容錯誤。等 5 分鐘後重試。`);
  } else {
    console.error(`共 ${errors.length} 項錯誤。請修正 SSOT 後重試。`);
  }
}

// ---------------------------------------------------------------------------
// 欄位標題解析
// ---------------------------------------------------------------------------

/**
 * 最長前綴比對。design.md 第二節：
 *   1. 去掉頭尾空白、轉小寫
 *   2. 找出「等於欄位名稱」或「以欄位名稱加分隔符開頭」的候選
 *   3. 取最長的（所以 `owl comment` 不會被誤認成 `owl`）
 *   4. 找不到就回傳 null，由呼叫端中止並指名
 */
function resolveHeader(normalizedHeader, columns) {
  let best = null;
  for (const column of columns) {
    for (const alias of column.aliases) {
      const matches =
        normalizedHeader === alias ||
        (normalizedHeader.startsWith(alias) && HEADER_SEPARATORS.has(normalizedHeader[alias.length]));
      if (matches && (best === null || alias.length > best.alias.length)) {
        best = { alias, field: column.field };
      }
    }
  }
  return best;
}

/**
 * 解析標題列，回傳「欄位名稱 → 欄索引」。
 *
 * 三種會中止的情況：
 *   看不懂的標題        —— 取不到值會讓整欄靜默變空（不變式 #5）
 *   兩個標題指向同一欄位 —— 後者覆蓋前者，前者的內容無聲消失
 *   缺少必要欄位        —— 同上
 *
 * 一種不中止：標題空白且整欄都沒有資料。試算表末端常留這種空欄，
 * 它沒有承載任何內容，忽略它不會遺失東西。標題空白但欄內有資料則中止。
 */
function buildColumnMap(rows, columns, group, errors) {
  const headers = rows[0];
  const fieldToIndex = {};
  const headerTextByField = {};
  const errorsBefore = errors.length;

  for (let i = 0; i < headers.length; i++) {
    const raw = headers[i];
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, ' ');

    if (normalized === '') {
      const hasData = rows.slice(1).some(row => (row[i] || '').trim() !== '');
      if (hasData) {
        addError(errors, group, '標題', `第 ${i + 1} 欄沒有標題，但欄內有資料。補上標題，或清空該欄。`);
      }
      continue;
    }

    const resolved = resolveHeader(normalized, columns);
    if (resolved === null) {
      addError(errors, group, '標題', `第 ${i + 1} 欄的標題「${trunc(raw)}」對不到任何預期欄位。檢查是否打錯字。`);
      continue;
    }
    if (resolved.field in fieldToIndex) {
      addError(
        errors,
        group,
        '標題',
        `欄位 ${resolved.field} 有兩欄：第 ${fieldToIndex[resolved.field] + 1} 欄「${trunc(headerTextByField[resolved.field])}」與第 ${i + 1} 欄「${trunc(raw)}」。刪掉多餘的一欄。`,
      );
      continue;
    }

    fieldToIndex[resolved.field] = i;
    headerTextByField[resolved.field] = raw.trim();
  }

  for (const column of columns) {
    if (column.column === 'required' && !(column.field in fieldToIndex)) {
      addError(errors, group, '標題', `缺少必要欄位「${column.field}」。`);
    }
  }

  // 標題有問題時，欄索引不可信。再往下逐列檢查只會產生一堆假錯誤。
  return errors.length === errorsBefore ? fieldToIndex : null;
}

/** 把資料列轉成以欄位名稱為鍵的物件。整列空白的列跳過（試算表末端的空列）。 */
function toRecords(rows, fieldToIndex) {
  return rows
    .slice(1)
    .map((cells, index) => ({ cells, line: index + 2 }))
    .filter(({ cells }) => cells.some(cell => (cell || '').trim() !== ''))
    .map(({ cells, line }) => {
      const record = { line };
      for (const [field, index] of Object.entries(fieldToIndex)) {
        record[field] = (cells[index] || '').trim();
      }
      return record;
    });
}

// ---------------------------------------------------------------------------
// 共通檢查
// ---------------------------------------------------------------------------

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function findPlaceholder(value) {
  const haystack = value.toLowerCase();
  return PLACEHOLDER_PATTERNS.find(pattern => haystack.includes(pattern.toLowerCase())) ?? null;
}

function isApproved(record) {
  return (record.status || '').trim().toLowerCase() === 'approved';
}

/**
 * status 的值檢查對「所有列」執行，不只已核可的列。
 * 把 Approved 打成 Approve 的列會被過濾掉，網站上少一筆而沒有人會發現。
 * 那是靜默失敗，正是本次要擋的東西。
 */
function checkStatusValues(records, group, errors, keyField = 'id') {
  for (const record of records) {
    const status = (record.status || '').trim().toLowerCase();
    if (status !== '' && status !== 'approved' && status !== 'rejected' && status !== 'needs review') {
      addError(errors, group, rowKey(record, keyField), `status 必須是 Approved、Rejected、Needs review 或空白，實際為「${trunc(record.status)}」。`);
    }
  }
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/;

function isIsoUtc(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString() === (value.includes('.') ? value : value.replace('Z', '.000Z'));
}

/**
 * Track 2 的指紋序號。
 *
 * 必須和 Apps Script 的 `PUBLISHED_ROW_SEQUENCE` 同語意：只數「任一發布欄位非空」的列。
 * 不可改用 `toRecords` 的列序號 —— 那份序號連「只填 reject_reason」的列也算進去，
 * 兩端就會對同一列算出不同序號，讓沒有人動過的列被誤判為需要重新核可。
 */
function publishedRowSequences(records, sheetKey) {
  const fields = PUBLISHED_FIELDS[sheetKey];
  let published = 0;
  return records.map(record => {
    if (fields.some(field => (record[field] || '').trim() !== '')) published++;
    return published;
  });
}

/** 已核可列必須帶有完整紀錄，且三份指紋都等於 Node 依目前內容重算的值。 */
function validateApprovalBinding(records, sheetKey, group, errors, keyField = 'id') {
  const sequences = sheetKey === SHEET_KEYS.TRACK_2 ? publishedRowSequences(records, sheetKey) : null;
  records.forEach((record, index) => {
    if (!isApproved(record)) return;
    const key = rowKey(record, keyField);
    const required = ['review_decision', 'review_fingerprint', 'approved_by', 'approved_at', 'approved_fingerprint', 'current_fingerprint'];
    for (const field of required) {
      if ((record[field] || '').trim() === '') addError(errors, group, key, `核可紀錄缺少 ${field}。`);
    }
    if ((record.review_decision || '').trim() !== 'Approved') {
      addError(errors, group, key, `review_decision 必須是 Approved，實際為「${trunc(record.review_decision) || '空白'}」。`);
    }
    if (record.approved_at && !isIsoUtc(record.approved_at.trim())) {
      addError(errors, group, key, `approved_at 必須是 ISO 8601 UTC，實際為「${trunc(record.approved_at)}」。`);
    }
    let expected;
    try {
      expected = fingerprintPublishedRow(sheetKey, record, sequences ? sequences[index] : undefined);
    } catch (error) {
      addError(errors, group, key, `無法計算內容指紋：${error.message}`);
      return;
    }
    for (const field of ['review_fingerprint', 'approved_fingerprint', 'current_fingerprint']) {
      const actual = (record[field] || '').trim();
      if (actual !== '' && (!SHA256_PATTERN.test(actual) || actual !== expected)) {
        addError(errors, group, key, `${field} 與目前發布內容不符。需要重新核可。`);
      }
    }
  });
}

/**
 * 必填欄位的值檢查只對「已核可的列」執行。
 *
 * 試算表是寫作者的工作區，一定有寫到一半的草稿列。
 * 對草稿列套必填檢查，等於任何人存檔到一半就擋住整份發布，
 * 產線會沒有人敢用。未核可的列進不了網站，它空著不構成風險。
 */
function checkRequiredValues(records, columns, fieldToIndex, group, errors, keyField = 'id') {
  for (const record of records) {
    for (const column of columns) {
      if (column.value !== 'required') continue;
      if (!(column.field in fieldToIndex)) continue;
      if (record[column.field] === '') {
        addError(errors, group, rowKey(record, keyField), `${column.field} 不可為空。`);
      }
    }
  }
}

/** 鍵值不可重複。重複時網站的 find() 只會拿到其中一筆，另一筆等於不存在。 */
function checkUniqueKeys(records, keyField, group, errors) {
  const seen = new Map();
  for (const record of records) {
    const value = record[keyField];
    if (value === '') continue; // 已由 checkRequiredValues 回報
    if (seen.has(value)) {
      addError(errors, group, rowKey(record, keyField), `${keyField} 與第 ${seen.get(value)} 列重複。`);
    } else {
      seen.set(value, record.line);
    }
  }
}

/**
 * 來源有資料列，但核可過濾後一筆都不剩時中止。
 *
 * 沒有這道防線，Track 1 的 status 欄剛建好、還沒核可任何列時，同步會寫出
 * `[]` 並回報「✅ 已寫入（0 筆）」—— 25 筆歷史與 16 筆討論全數消失，程式說成功。
 * 全數清空是最大幅度的內容倒退，它必須出聲。
 *
 * design.md 第四節只為 site_tldr 寫了這條（「order ≥ 1 至少要有一列通過核可」）。
 * 這裡把同一條規則套到 Track 1 與 Track 2。
 */
function checkNotEmptyAfterApproval(records, approved, group, errors) {
  if (records.length > 0 && approved.length === 0) {
    addError(
      errors,
      group,
      '內容',
      `有 ${records.length} 列資料，但沒有任何一列的 status 是 Approved。同步會寫出空檔案，網站上這一軌的內容會全數消失。確認是否忘了核可。`,
    );
  }
}

function checkPlaceholders(record, fields, group, errors, keyField = 'id') {
  for (const field of fields) {
    const value = record[field];
    if (!value) continue;
    const hit = findPlaceholder(value);
    if (hit !== null) {
      addError(errors, group, rowKey(record, keyField), `${field} 含有測試字串「${hit}」。`);
    }
  }
}

// ---------------------------------------------------------------------------
// 抓取
// ---------------------------------------------------------------------------

async function fetchCSV(url, group, errors, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url);
  } catch (err) {
    addError(errors, group, '抓取', `連不上試算表：${err.message}`);
    return null;
  }
  if (!response.ok) {
    addError(errors, group, '抓取', `試算表回應 HTTP ${response.status}。確認分頁仍是「發布到網路」狀態。`);
    return null;
  }
  const text = await response.text();
  if (/^\s*<(!doctype|html)/i.test(text)) {
    addError(errors, group, '抓取', '回應不是 CSV，是一個 HTML 網頁。網址要用「發布到網路」產生的 CSV 匯出網址。');
    return null;
  }
  return text;
}

/**
 * Google 的發布 CSV 有多份快取，有時送出公式還在計算的快照：
 * status 與 current_fingerprint 兩個衍生欄顯示「載入中…」或「#NAME?」。
 * 那不是內容錯誤。直接交給驗證，編輯會看到數十行 status 錯誤，以為內容壞了。
 *
 * 所以抓取層在衍生欄出現未算完值時重抓。驗證層一個字都不改：
 *   - 只比對衍生欄，只做完全相等比對。內容欄寫著「載入中…」不觸發重抓。
 *     `#FINGERPRINT! …` 是內容錯誤，不在清單內。
 *   - 一份快照要嘛整份採用，要嘛整份丟棄。不拼接。
 *   - 被採用的快照照原樣跑完全部驗證。重抓只改變「多早成功」，不改變「什麼能上線」。
 *   - 重抓期間內容投影（去掉衍生欄的所有格子）必須相同。重抓只允許補齊衍生欄。
 *
 * 規格與實測依據見 docs/constitution-features/070-sync-csv-loading-snapshot.md。
 */
const DERIVED_FIELDS = ['status', 'current_fingerprint'];
const PENDING_FORMULA_VALUES = ['載入中…', 'Loading...', '#NAME?'];
const MAX_FETCH_ATTEMPTS = 8;
const RETRY_DELAYS_SECONDS = [10, 10, 20, 30, 45, 60, 90];
const SNAPSHOT_KEY = '快照';
const COLUMNS_BY_GROUP = { [TRACK_1]: TRACK_1_COLUMNS, [TRACK_2]: TRACK_2_COLUMNS, [SITE_TLDR]: SITE_TLDR_COLUMNS };

/**
 * 找出衍生欄是未算完值的格子，並算出內容投影。
 * 標題解析失敗時回傳 null：那份 CSV 交給驗證，讓驗證報標題錯誤。
 */
function findPendingCells(csv, columns) {
  const rows = parseCSVRows(csv);
  if (rows.length === 0) return null;
  const fieldToIndex = buildColumnMap(rows, columns, '', []);
  if (fieldToIndex === null) return null;

  const derivedIndexes = new Set(DERIVED_FIELDS.map(field => fieldToIndex[field]));
  const projection = JSON.stringify(rows.map(row => row.filter((_, index) => !derivedIndexes.has(index))));

  const keyField = columns[0].field;
  const cells = [];
  for (const record of toRecords(rows, fieldToIndex)) {
    for (const field of DERIVED_FIELDS) {
      if (PENDING_FORMULA_VALUES.includes(record[field])) {
        cells.push({ key: rowKey(record, keyField), line: record.line, field, value: record[field] });
      }
    }
  }
  return { cells, projection };
}

/** 例：`36 列的 status／current_fingerprint 顯示「載入中…」` */
function describePendingCells(cells) {
  const rows = new Set(cells.map(cell => cell.line)).size;
  const fields = DERIVED_FIELDS.filter(field => cells.some(cell => cell.field === field));
  const values = PENDING_FORMULA_VALUES.filter(value => cells.some(cell => cell.value === value));
  return `${rows} 列的 ${fields.join('／')} 顯示「${values.join('、')}」`;
}

const defaultFetchIO = {
  fetch: url => fetch(url),
  sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
  log: message => console.log(message),
  delayScale: CONFIG.RETRY_DELAY_SCALE,
};

/**
 * 抓一個分頁，直到拿到一份沒有未算完值的快照，最多 MAX_FETCH_ATTEMPTS 次。
 * 回傳要交給驗證的 CSV；失敗時寫入 errors 並回傳 null。
 */
async function fetchSettledCSV(source, errors, io = defaultFetchIO) {
  const { group, url } = source;
  const pendingSnapshots = [];

  for (let attempt = 1; attempt <= MAX_FETCH_ATTEMPTS; attempt++) {
    const csv = await fetchCSV(url, group, errors, io.fetch);
    if (csv === null) return null;

    const snapshot = findPendingCells(csv, COLUMNS_BY_GROUP[group]);
    if (snapshot === null) return csv;

    const changed = pendingSnapshots.find(earlier => earlier.projection !== snapshot.projection);
    if (changed !== undefined) {
      addError(
        errors,
        group,
        SNAPSHOT_KEY,
        `重抓期間發布內容改變了（第 ${changed.attempt} 次與第 ${attempt} 次不同）。可能有人正在編輯試算表。等編輯完成 5 分鐘後重跑同步。`,
      );
      return null;
    }

    if (snapshot.cells.length === 0) {
      if (attempt > 1) io.log(`✅ ${group} 第 ${attempt} 次抓到算完的發布版。`);
      return csv;
    }

    pendingSnapshots.push({ attempt, projection: snapshot.projection });
    const description = describePendingCells(snapshot.cells);
    if (attempt === MAX_FETCH_ATTEMPTS) {
      // 不交給驗證：那只會印出一串「status 必須是…實際為「載入中…」」，正是讓編輯誤以為內容壞掉的輸出。
      addError(
        errors,
        group,
        SNAPSHOT_KEY,
        `發布版連續 ${MAX_FETCH_ATTEMPTS} 次都還沒算完：${description}。這不是內容錯誤，核可紀錄沒有被比對。等 5 分鐘後重跑同步。一直出現時，打開試算表確認 status 欄已經算完、選單列有「Review」。`,
      );
      return null;
    }

    const delay = RETRY_DELAYS_SECONDS[attempt - 1];
    io.log(`⏳ ${group} 的發布版還沒算完：${description}。${delay} 秒後重抓（第 ${attempt + 1}／${MAX_FETCH_ATTEMPTS} 次）。`);
    await io.sleep(delay * io.delayScale * 1000);
  }
}

// ---------------------------------------------------------------------------
// Track 1 — 歷史軌
// ---------------------------------------------------------------------------

function buildTrack1(csv, errors) {
  const rows = parseCSVRows(csv);
  if (rows.length < 2) {
    addError(errors, TRACK_1, '內容', '試算表沒有資料列。');
    return null;
  }

  const fieldToIndex = buildColumnMap(rows, TRACK_1_COLUMNS, TRACK_1, errors);
  if (fieldToIndex === null) return null;

  const records = toRecords(rows, fieldToIndex);
  checkStatusValues(records, TRACK_1, errors);
  validateApprovalBinding(records, SHEET_KEYS.TRACK_1, TRACK_1, errors);

  const approved = records.filter(isApproved);
  checkNotEmptyAfterApproval(records, approved, TRACK_1, errors);
  checkRequiredValues(approved, TRACK_1_COLUMNS, fieldToIndex, TRACK_1, errors);
  checkUniqueKeys(approved, 'id', TRACK_1, errors);

  for (const record of approved) {
    if (record.year !== '' && !/^\d{4}$/.test(record.year)) {
      addError(errors, TRACK_1, rowKey(record), `year 應為 4 位數字，實際為「${trunc(record.year)}」。`);
    }
    if (record.image_url && !isHttpUrl(record.image_url)) {
      addError(errors, TRACK_1, rowKey(record), `image_url 不是合法網址，實際為「${trunc(record.image_url)}」。`);
    }
    checkPlaceholders(record, ['title', 'content', 'ruling', 'handwriting'], TRACK_1, errors);
  }

  if (errors.length > 0) return null;

  return approved
    .map(record => ({
      id: record.id,
      category: record.category,
      textbook: {
        chapter: record.chapter ?? '',
        content: record.content,
        handwriting: record.handwriting ?? '',
      },
      reality: {
        year: record.year,
        title: record.title,
        ruling: record.ruling,
        ruling_id: record.ruling_id,
        bgImage: record.image_url ?? '',
      },
    }))
    .sort((a, b) => parseInt(a.reality.year, 10) - parseInt(b.reality.year, 10));
}

// ---------------------------------------------------------------------------
// Track 2 — 討論軌
// ---------------------------------------------------------------------------

function buildTrack2(csv, errors) {
  const rows = parseCSVRows(csv);
  if (rows.length < 2) {
    addError(errors, TRACK_2, '內容', '試算表沒有資料列。');
    return null;
  }

  const fieldToIndex = buildColumnMap(rows, TRACK_2_COLUMNS, TRACK_2, errors);
  if (fieldToIndex === null) return null;

  const records = toRecords(rows, fieldToIndex);
  checkStatusValues(records, TRACK_2, errors);
  validateApprovalBinding(records, SHEET_KEYS.TRACK_2, TRACK_2, errors);

  const approved = records.filter(isApproved);
  checkNotEmptyAfterApproval(records, approved, TRACK_2, errors);
  checkRequiredValues(approved, TRACK_2_COLUMNS, fieldToIndex, TRACK_2, errors);
  checkUniqueKeys(approved, 'id', TRACK_2, errors);

  for (const record of approved) {
    if (record.link !== '' && !isHttpUrl(record.link)) {
      addError(errors, TRACK_2, rowKey(record), `link 不是合法網址，實際為「${trunc(record.link)}」。`);
    }
    if (record.vibe !== '' && !ALLOWED_VIBES.includes(record.vibe)) {
      addError(errors, TRACK_2, rowKey(record), `vibe「${trunc(record.vibe)}」不在允許清單內。允許的值：${ALLOWED_VIBES.join('、')}。`);
    }
    const sticky = (record.sticky || '').toLowerCase();
    if (sticky !== '' && sticky !== 'true' && sticky !== 'false') {
      addError(errors, TRACK_2, rowKey(record), `sticky 必須是 TRUE、FALSE 或空白，實際為「${trunc(record.sticky)}」。`);
    }
    if (record.views && !/^\d+$/.test(record.views)) {
      addError(errors, TRACK_2, rowKey(record), `views 必須是非負整數，實際為「${trunc(record.views)}」。`);
    }
    checkPlaceholders(record, ['title', 'author', 'abstract', 'owl_comment'], TRACK_2, errors);
    // case_ref 與 stance 要嘛都填，要嘛都空白。「有字號、沒立場」的文章在 019 的頁面沒有位置。
    const hasCase = (record.case_ref || '') !== '';
    const hasStance = (record.stance || '') !== '';
    if (hasCase !== hasStance) {
      addError(errors, TRACK_2, rowKey(record), `case_ref 與 stance 必須同時填寫或同時空白。實際：case_ref「${trunc(record.case_ref) || '空白'}」、stance「${trunc(record.stance) || '空白'}」。`);
    }
    // 用 Object.hasOwn，不用 in。in 會讓 toString 之類的原型鍵通過。
    if (hasCase && !Object.hasOwn(VERIFIED_CASE_REFS, record.case_ref)) {
      addError(errors, TRACK_2, rowKey(record), `case_ref「${trunc(record.case_ref)}」不在已查證的判決字號清單內。允許的值：${Object.keys(VERIFIED_CASE_REFS).join('、')}。`);
    }
    if (hasStance && !ALLOWED_STANCES.includes(record.stance)) {
      addError(errors, TRACK_2, rowKey(record), `stance「${trunc(record.stance)}」不在允許清單內。允許的值：${ALLOWED_STANCES.join('、')}。`);
    }
  }

  if (errors.length > 0) return null;

  // 鍵的順序決定 discussions.json 的欄位順序。維持現有順序，讓 PR 的 diff 只顯示真正的內容差異。
  return approved.map(record => ({
    id: record.id,
    category: record.category,
    title: record.title,
    author: record.author,
    year: record.year,
    abstract: record.abstract,
    link: record.link,
    ...(record.views ? { views: parseInt(record.views, 10) } : {}),
    owl_comment: record.owl_comment ?? '',
    ...(record.owl_depth_comment ? { owl_depth_comment: record.owl_depth_comment } : {}),
    ...(record.vibe ? { vibe: record.vibe } : {}),
    sticky: (record.sticky || '').toLowerCase() === 'true',
    ...(record.full_content ? { full_content: record.full_content } : {}),
    ...(record.case_ref ? { case_ref: record.case_ref } : {}),
    ...(record.stance ? { stance: record.stance } : {}),
  }));
}

// ---------------------------------------------------------------------------
// site_tldr — 網站置頂摘要區塊
// ---------------------------------------------------------------------------

/**
 * 還原成 discussions.json 裡 id 為 tldr 的那一筆。design.md 第二節：
 *   1. 取 status = Approved 的列，依 order 排序
 *   2. order 0 → 這筆的 title 與 link
 *   3. order ≥ 1 → 各列組成 `**{label}**：{text}`，用換行接起來
 *   4. 產出 id: 'tldr'、category: 'Official TL;DR'、author: '憲庭加好友'
 *
 * id 的值不可以改。網站用 DISCUSSIONS_DATA.find(item => item.id === 'tldr') 找它，
 * 而 OfficialTLDR 的第一行是 if (!item) return null —— 找不到不會報錯，整個區塊直接消失。
 */
function buildSiteTldr(csv, errors) {
  const rows = parseCSVRows(csv);
  if (rows.length < 2) {
    addError(errors, SITE_TLDR, '內容', '試算表沒有資料列。');
    return null;
  }

  const fieldToIndex = buildColumnMap(rows, SITE_TLDR_COLUMNS, SITE_TLDR, errors);
  if (fieldToIndex === null) return null;

  const records = toRecords(rows, fieldToIndex);
  checkStatusValues(records, SITE_TLDR, errors, 'order');
  validateApprovalBinding(records, SHEET_KEYS.SITE_TLDR, SITE_TLDR, errors, 'order');

  const approved = records.filter(isApproved);
  checkRequiredValues(approved, SITE_TLDR_COLUMNS, fieldToIndex, SITE_TLDR, errors, 'order');

  for (const record of approved) {
    if (record.order !== '' && !/^\d+$/.test(record.order)) {
      addError(errors, SITE_TLDR, rowKey(record, 'order'), `order 必須是非負整數，實際為「${trunc(record.order)}」。`);
    }
    checkPlaceholders(record, ['label', 'text'], SITE_TLDR, errors, 'order');
  }
  checkUniqueKeys(approved, 'order', SITE_TLDR, errors);

  const heading = approved.find(record => record.order === '0');
  if (heading === undefined) {
    const unapproved = records.find(record => record.order === '0');
    if (unapproved === undefined) {
      addError(errors, SITE_TLDR, 'order 0', '缺少 order 0 的列。那一列是摘要區塊的標題與出處連結。');
    } else {
      // 只收 Approved 的話，空白會讓標題和連結被濾掉，摘要區塊會變成沒有抬頭、點不出去。
      addError(errors, SITE_TLDR, 'order 0', `order 0 的 status 必須是 Approved，實際為「${trunc(unapproved.status) || '空白'}」。`);
    }
  } else if (!isHttpUrl(heading.link)) {
    addError(errors, SITE_TLDR, 'order 0', `link 不是合法網址，實際為「${trunc(heading.link) || '空白'}」。`);
  }

  const points = approved
    .filter(record => record.order !== '' && record.order !== '0' && /^\d+$/.test(record.order))
    .sort((a, b) => parseInt(a.order, 10) - parseInt(b.order, 10));

  if (points.length === 0) {
    addError(errors, SITE_TLDR, '內容', 'order ≥ 1 沒有任何一列通過核可。摘要區塊會沒有內容。');
  }
  for (const record of points) {
    if (record.label === '') {
      addError(errors, SITE_TLDR, rowKey(record, 'order'), 'label 不可為空。它是這個重點的小標。');
    }
  }

  if (errors.length > 0) return null;

  return {
    id: 'tldr',
    category: 'Official TL;DR',
    title: heading.text,
    author: '憲庭加好友',
    year: '',
    abstract: points.map(record => `**${record.label}**：${record.text}`).join('\n'),
    link: heading.link,
    owl_comment: '',
    sticky: false,
  };
}

// ---------------------------------------------------------------------------
// 跨分頁檢查
// ---------------------------------------------------------------------------

/**
 * discussions.json 由兩個來源合併而成：Track 2 的列，加上 site_tldr 組出的那一筆。
 * 兩邊撞到同一個 id 時中止。
 *
 * 這是 tldr 從 Track 2 搬到 site_tldr 留下的過渡狀態：舊的那一列還在 Track 2。
 * 不擋的話兩筆同 id 都會寫進去，而網站的
 * DISCUSSIONS_DATA.find(item => item.id === 'tldr') 只會拿到排在前面的 Track 2 舊版，
 * site_tldr 分頁的內容被靜默忽略 —— 看起來一切正常，內容卻是舊的。
 *
 * 不用「後者覆蓋前者」或「先到先贏」解決。那只是換一種靜默行為。
 */
function checkMergedDiscussionIds(fromTrack2, tldr, errors) {
  const track2Ids = new Set(fromTrack2.map(record => record.id));
  if (track2Ids.has(tldr.id)) {
    addError(
      errors,
      SITE_TLDR,
      tldr.id,
      `id 在兩個分頁各出現一次：Track 2_discussion 有一列 id 為「${tldr.id}」，site_tldr 也組出同一個 id。網站只會讀到其中一筆。請刪掉 Track 2_discussion 裡 id 為「${tldr.id}」的那一列 —— 它的內容已經搬到 site_tldr 分頁。`,
    );
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

async function main() {
  console.log('🚀 Starting Content Sync...');

  const errors = [];

  const sources = [
    { group: TRACK_1, name: 'TRACK_1_CSV_URL', url: CONFIG.TRACK_1_CSV },
    { group: TRACK_2, name: 'TRACK_2_CSV_URL', url: CONFIG.TRACK_2_CSV },
    { group: SITE_TLDR, name: 'SITE_TLDR_CSV_URL', url: CONFIG.SITE_TLDR_CSV },
  ];
  for (const source of sources) {
    if (source.url === '') {
      addError(errors, SETTINGS, source.name, `環境變數未設定。同步需要 ${source.group} 分頁的發布 CSV 網址。`);
    }
  }
  if (errors.length > 0) return abort(errors);

  console.log('⏳ 讀取試算表…');
  const [csv1, csv2, csv3] = await Promise.all(sources.map(source => fetchSettledCSV(source, errors)));
  if (errors.length > 0) return abort(errors);

  console.log('⏳ 檢查資料…');
  const history = buildTrack1(csv1, errors);
  const discussions = buildTrack2(csv2, errors);
  const tldr = buildSiteTldr(csv3, errors);
  if (errors.length === 0) checkMergedDiscussionIds(discussions, tldr, errors);
  if (errors.length > 0) return abort(errors);

  // 全部通過才寫。序列化完成後才動硬碟，避免寫到一半失敗留下半份檔案。
  const historyJSON = JSON.stringify(history, null, 2);
  const discussionsJSON = JSON.stringify([...discussions, tldr], null, 2);

  writeOutputsAtomically(CONFIG.OUTPUT_DIR, {
    'history.json': historyJSON,
    'discussions.json': discussionsJSON,
  });

  console.log(`✅ 檢查通過，已寫入 src/data/history.json（${history.length} 筆）`);
  console.log(`✅ 檢查通過，已寫入 src/data/discussions.json（${discussions.length + 1} 筆，含 tldr）`);
  // 老師簽核摘要（feature 076）。第一期只記錄，不擋發布。T1 已通過驗證，這裡重讀只為取得列與標題。
  const track1Rows = parseCSVRows(csv1);
  const track1Columns = buildColumnMap(track1Rows, TRACK_1_COLUMNS, TRACK_1, []);
  console.log(formatSignoffSummary(summarizeSignoffs(toRecords(track1Rows, track1Columns), SHEET_KEYS.TRACK_1, track1Columns)));
  console.log('🏁 同步完成。下一步：檢查 git diff，開 PR，讓編輯台看過預覽再合併。');
}

function abort(errors) {
  report(errors);
  process.exitCode = 1;
}

function writeOutputsAtomically(outputDir, files, io = fs) {
  io.mkdirSync(outputDir, { recursive: true });
  const parent = path.dirname(outputDir);
  const staging = io.mkdtempSync(path.join(parent, '.content-sync-'));
  const replaced = [];
  try {
    for (const [name, content] of Object.entries(files)) {
      io.writeFileSync(path.join(staging, `${name}.new`), content);
    }
    for (const name of Object.keys(files)) {
      const target = path.join(outputDir, name);
      const backup = path.join(staging, `${name}.old`);
      if (io.existsSync(target)) io.renameSync(target, backup);
      replaced.push({ target, backup, hadOriginal: io.existsSync(backup) });
      io.renameSync(path.join(staging, `${name}.new`), target);
    }
  } catch (error) {
    for (const { target, backup, hadOriginal } of replaced.reverse()) {
      if (io.existsSync(target)) io.rmSync(target, { recursive: true, force: true });
      if (hadOriginal && io.existsSync(backup)) io.renameSync(backup, target);
    }
    throw error;
  } finally {
    io.rmSync(staging, { recursive: true, force: true });
  }
}

/**
 * 本檔被直接執行時跑同步，被 import 時什麼都不做（測試靠這一點匯入本檔）。
 *
 * 不可以比字串。__filename 已解開符號連結，process.argv[1] 沒有。
 * macOS 的 /var 是 /private/var 的符號連結，字串比對會讓直接執行被當成 import：
 * exit 0、沒有輸出、沒有檔案。呼叫端會以為同步通過。
 *
 *   run      —— 兩者解開符號連結後相同
 *   import   —— 不同，且檔名也不同（別的程式匯入本檔）
 *   mismatch —— 不同，但檔名相同，或無法解開路徑。看起來是要執行本檔，卻認不出來，要大聲失敗
 */
function resolveEntry(argv1, filename, realpath = fs.realpathSync) {
  if (!argv1) return 'import';
  let entry;
  let self;
  try {
    entry = realpath(path.resolve(argv1));
    self = realpath(filename);
  } catch {
    return 'mismatch';
  }
  if (entry === self) return 'run';
  return path.basename(argv1) === path.basename(filename) ? 'mismatch' : 'import';
}

export {
  buildTrack1, buildTrack2, buildSiteTldr, validateApprovalBinding, writeOutputsAtomically,
  findPendingCells, fetchSettledCSV, resolveEntry,
  // 只供 scripts/content-review/ 重算指紋（feature 080）：與同步用同一套標題解析與序號。
  parseCSVRows, buildColumnMap, toRecords, publishedRowSequences, COLUMNS_BY_GROUP,
  TRACK_1, TRACK_2, SITE_TLDR,
};

const entry = resolveEntry(process.argv[1], __filename);
if (entry === 'run') {
  main();
} else if (entry === 'mismatch') {
  console.error(`⛔ 入口判斷失敗：執行的檔案是 ${process.argv[1]}，本程式位於 ${__filename}，兩者解開符號連結後仍不相同。同步沒有執行。請用 npm run sync-content 或 node scripts/sync-content.mjs 執行。`);
  process.exitCode = 1;
}
