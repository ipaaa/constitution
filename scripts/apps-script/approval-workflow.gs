/** fingerprint-v1、審核選單與 Review 核可寫回（feature 080）。部署順序見 docs/content-pipeline/operations.md。 */

const APPROVAL_VERSION = 'approval-content-v1';
const APPROVAL_FIELDS = {
  'Track 1_history': ['id', 'category', 'chapter', 'content', 'handwriting', 'year', 'title', 'ruling', 'ruling_id', 'image_url'],
  'Track 2_discussion': ['id', 'category', 'title', 'author', 'year', 'abstract', 'link', 'views', 'owl_comment', 'owl_depth_comment', 'vibe', 'sticky', 'full_content'],
};
/** 選填發布欄位：有值才計入指紋，空白時指紋不變。不參與序號。欄位不存在時不中止。 */
const OPTIONAL_APPROVAL_FIELDS = {
  'Track 2_discussion': ['case_ref', 'stance'],
};
const REVIEW_FIELDS = [
  'status', 'review_decision', 'review_fingerprint', 'approved_by', 'approved_at',
  'approved_fingerprint', 'current_fingerprint', 'reject_reason',
];
const WRITABLE_REVIEW_FIELDS = REVIEW_FIELDS.filter(function(field) {
  return field !== 'status' && field !== 'current_fingerprint';
});
const HEADER_SEPARATORS = ' \t(（[［{｛-–—:：/｜|,，';
/**
 * 老師簽核三欄（feature 076）。B 類，只由選單寫入。不參與指紋，也不是公式欄。
 * 適用分頁與 scripts/teacher-signoff.mjs 的 SIGNOFF_SHEETS 必須相同。第一期只有 T1。
 */
const SIGNOFF_FIELDS = ['signoff_by', 'signoff_ref', 'signoff_fingerprint'];
const SIGNOFF_SHEETS = ['Track 1_history'];
/** 版本短碼長度。與 scripts/content-fingerprint.mjs 的 SHORT_CODE_LENGTH 相同。 */
const SIGNOFF_SHORT_CODE_LENGTH = 8;
/** 指令碼屬性：老師代稱清單，以換行、逗號或頓號分隔。由 captain 設定，不寫進 repo。 */
const TEACHER_LABELS_PROPERTY = 'TEACHER_SIGNOFF_LABELS';
/**
 * Review 核可寫回（feature 080）。first officer 經 Apps Script API（scripts.run）以 owner 帳號呼叫
 * approveRowsFromReview／undoReviewWriteback。寫入、檢查、復原與選單共用 writeReviewRows_。
 */
const REVIEW_WRITEBACK_SHEETS = ['Track 1_history', 'Track 2_discussion', 'site_tldr'];
const WRITEBACK_LOG_SHEET = '審核寫回紀錄';
const WRITEBACK_LOG_FIELDS = [
  'batch_id', 'written_at', 'sheet', 'row_key', 'sheet_row', 'fingerprint', 'briefing', 'version', 'rev',
  'decision_at', 'field', 'old_value', 'new_value', 'undone_at',
];
/** signoff_ref 的證據格式（feature 080 第 3.3 節）。只有識別碼，不是分享連結。與 writeback.mjs 相同。 */
const REVIEW_SIGNOFF_REF_PATTERN = /^review briefing:[0-9a-f]{32} v[1-9][0-9]* ann:[A-Za-z0-9:_-]+(,[A-Za-z0-9:_-]+)*$/;
/** 選用的指令碼屬性：API 執行時取不到所屬試算表才用。 */
const WRITEBACK_SPREADSHEET_PROPERTY = 'SSOT_SPREADSHEET_ID';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Review')
    .addItem('安裝／更新公式', 'installApprovalFormulas')
    .addSeparator()
    .addItem('核可選取列', 'approveActiveRows')
    .addItem('核可選取列（附老師簽核）', 'approveActiveRowsWithSignoff')
    .addItem('拒絕選取列', 'promptRejectActiveRows')
    .addToUi();
}

function normalizeApprovalText_(value) {
  return String(value == null ? '' : value).normalize('NFC').replace(/\r\n?/g, '\n').trim();
}

function normalizeApprovalInteger_(value, field) {
  const text = normalizeApprovalText_(value);
  if (!/^\d+$/.test(text)) throw new Error(field + ' 必須是非負整數。');
  return text.replace(/^0+(?=\d)/, '');
}

/** ISO 8601 UTC，且必須是真實曆日。Date 會把 2026-02-31 進位成 3-03，往返比對即拒絕。 */
function isApprovalIsoUtc_(value) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return false;
  const parsed = new Date(value);
  if (isNaN(parsed.getTime())) return false;
  return parsed.toISOString() === (value.indexOf('.') >= 0 ? value : value.replace('Z', '.000Z'));
}

function normalizeApprovalField_(field, value) {
  if (field === 'sticky') {
    const text = normalizeApprovalText_(value).toLowerCase();
    if (text === '' || text === 'false') return 'false';
    if (text === 'true') return 'true';
    throw new Error('sticky 必須是 TRUE、FALSE 或空白。');
  }
  if (field === 'views') {
    const text = normalizeApprovalText_(value);
    return text === '' ? '' : normalizeApprovalInteger_(text, field);
  }
  if (field === 'order') return normalizeApprovalInteger_(value, field);
  return normalizeApprovalText_(value);
}

function approvalFieldsFor_(sheetKey, values) {
  if (sheetKey === 'site_tldr') {
    return normalizeApprovalInteger_(values[0], 'order') === '0'
      ? ['order', 'text', 'link'] : ['order', 'label', 'text'];
  }
  if (!APPROVAL_FIELDS[sheetKey]) throw new Error('不支援的分頁「' + sheetKey + '」。');
  return APPROVAL_FIELDS[sheetKey];
}

function approvalFingerprint_(sheetKey, values, sequence, optionalValues) {
  const fields = approvalFieldsFor_(sheetKey, values);
  const sourceFields = sheetKey === 'site_tldr' ? ['order', 'label', 'text', 'link'] : APPROVAL_FIELDS[sheetKey];
  const record = {};
  sourceFields.forEach(function(field, index) { record[field] = values[index]; });
  const projection = fields.map(function(field) {
    return [field, normalizeApprovalField_(field, record[field])];
  });
  (OPTIONAL_APPROVAL_FIELDS[sheetKey] || []).forEach(function(field, index) {
    const value = normalizeApprovalText_(optionalValues ? optionalValues[index] : '');
    if (value !== '') projection.push([field, value]);
  });
  if (sheetKey === 'Track 2_discussion') {
    const normalizedSequence = normalizeApprovalInteger_(sequence, 'sequence');
    if (normalizedSequence === '0') throw new Error('Track 2 序號必須從 1 起算。');
    projection.push(['__sequence', normalizedSequence]);
  }
  const payload = JSON.stringify([APPROVAL_VERSION, sheetKey, projection]);
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, payload, Utilities.Charset.UTF_8)
    .map(function(byte) { return ('0' + ((byte + 256) % 256).toString(16)).slice(-2); })
    .join('');
}

/**
 * 試算表公式：依固定欄位順序傳值。Track 2 在發布欄位之後接非空資料列序號，再接選填欄位。
 * 選填欄位排在序號之後：舊公式沒有這幾個參數，視為空白，算出與舊版相同的指紋。
 */
function CONTENT_FINGERPRINT(sheetKey) {
  const args = Array.prototype.slice.call(arguments, 1);
  const count = APPROVAL_FIELDS[sheetKey] ? APPROVAL_FIELDS[sheetKey].length : 4;
  const values = args.slice(0, count);
  if (values.every(function(value) { return normalizeApprovalText_(value) === ''; })) return '';
  try {
    return approvalFingerprint_(sheetKey, values, sheetKey === 'Track 2_discussion' ? args[count] : undefined, args.slice(count + 1));
  } catch (error) {
    return '#FINGERPRINT! ' + error.message;
  }
}

/** 試算表公式：計算到目前列為止，有任一發布欄位非空的列數。 */
function PUBLISHED_ROW_SEQUENCE() {
  const columns = Array.prototype.slice.call(arguments);
  const height = Math.max.apply(null, columns.map(function(column) { return Array.isArray(column) ? column.length : 1; }));
  let count = 0;
  for (let row = 0; row < height; row++) {
    if (columns.some(function(column) {
      const value = Array.isArray(column) ? (Array.isArray(column[row]) ? column[row][0] : column[row]) : column;
      return normalizeApprovalText_(value) !== '';
    })) count++;
  }
  return count;
}

/** 試算表公式：任何缺漏、未知決定或指紋不一致都不顯示 Approved。 */
function APPROVAL_STATUS(currentFingerprint, decision, reviewFingerprint, approvedBy, approvedAt, approvedFingerprint) {
  const current = normalizeApprovalText_(currentFingerprint);
  if (current === '') return '';
  if (!/^[a-f0-9]{64}$/.test(current)) return 'Needs review';
  const normalizedDecision = normalizeApprovalText_(decision);
  if (normalizedDecision === 'Rejected' && normalizeApprovalText_(reviewFingerprint) === current) return 'Rejected';
  if (normalizedDecision !== 'Approved') return 'Needs review';
  const complete = normalizeApprovalText_(approvedBy) !== '' && isApprovalIsoUtc_(normalizeApprovalText_(approvedAt));
  return complete && normalizeApprovalText_(reviewFingerprint) === current && normalizeApprovalText_(approvedFingerprint) === current
    ? 'Approved' : 'Needs review';
}

function resolveApprovalHeaders_(sheet) {
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
  const expected = (APPROVAL_FIELDS[sheet.getName()] || ['order', 'label', 'text', 'link']).concat(REVIEW_FIELDS);
  const optional = (OPTIONAL_APPROVAL_FIELDS[sheet.getName()] || [])
    .concat(SIGNOFF_SHEETS.indexOf(sheet.getName()) >= 0 ? SIGNOFF_FIELDS : []);
  const result = {};
  headers.forEach(function(raw, index) {
    const normalized = normalizeApprovalText_(raw).toLowerCase().replace(/\s+/g, ' ');
    let best = '';
    expected.concat(optional).forEach(function(field) {
      if ((normalized === field || (normalized.indexOf(field) === 0 && HEADER_SEPARATORS.indexOf(normalized.charAt(field.length)) >= 0)) && field.length > best.length) best = field;
    });
    if (best) {
      if (result[best] != null) throw new Error('欄位「' + best + '」重複。');
      result[best] = index + 1;
    }
  });
  expected.forEach(function(field) { if (result[field] == null) throw new Error('缺少欄位「' + field + '」。'); });
  return result;
}

function columnA1_(column) {
  let label = '';
  while (column > 0) {
    column--;
    label = String.fromCharCode(65 + column % 26) + label;
    column = Math.floor(column / 26);
  }
  return label;
}

function installApprovalFormulas() {
  const sheet = SpreadsheetApp.getActiveSheet();
  const key = sheet.getName();
  if (key !== 'Track 1_history' && key !== 'Track 2_discussion' && key !== 'site_tldr') throw new Error('這個分頁不支援核可公式。');
  const columns = resolveApprovalHeaders_(sheet);
  const lastRow = Math.max(sheet.getLastRow(), 2);
  const fields = key === 'site_tldr' ? ['order', 'label', 'text', 'link'] : APPROVAL_FIELDS[key];
  for (let row = 2; row <= lastRow; row++) {
    const refs = fields.map(function(field) { return columnA1_(columns[field]) + row; });
    let args = refs;
    if (key === 'Track 2_discussion') {
      const ranges = fields.map(function(field) { const col = columnA1_(columns[field]); return col + '$2:' + col + row; });
      args = refs.concat('PUBLISHED_ROW_SEQUENCE(' + ranges.join(',') + ')');
      // 選填欄位都還沒建時，公式與舊版逐字相同。只建了一欄時，另一欄以空字串占位。
      const optional = OPTIONAL_APPROVAL_FIELDS[key];
      if (optional.some(function(field) { return columns[field] != null; })) {
        args = args.concat(optional.map(function(field) { return columns[field] != null ? columnA1_(columns[field]) + row : '""'; }));
      }
    }
    sheet.getRange(row, columns.current_fingerprint).setFormula('=CONTENT_FINGERPRINT("' + key + '",' + args.join(',') + ')');
    sheet.getRange(row, columns.status).setFormula('=APPROVAL_STATUS(' + [
      'current_fingerprint', 'review_decision', 'review_fingerprint', 'approved_by', 'approved_at', 'approved_fingerprint',
    ].map(function(field) { return columnA1_(columns[field]) + row; }).join(',') + ')');
  }
  SpreadsheetApp.flush();
}

function promptRejectActiveRows() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt('拒絕選取列', '輸入退回原因：', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() === ui.Button.OK) rejectActiveRows(response.getResponseText());
}

function fingerprintForSheetRow_(sheet, columns, row) {
  const key = sheet.getName();
  const fields = key === 'site_tldr' ? ['order', 'label', 'text', 'link'] : APPROVAL_FIELDS[key];
  const values = fields.map(function(field) { return sheet.getRange(row, columns[field]).getDisplayValue(); });
  let sequence;
  let optionalValues;
  if (key === 'Track 2_discussion') {
    optionalValues = OPTIONAL_APPROVAL_FIELDS[key].map(function(field) {
      return columns[field] != null ? sheet.getRange(row, columns[field]).getDisplayValue() : '';
    });
    sequence = 0;
    for (let candidate = 2; candidate <= row; candidate++) {
      const hasContent = fields.some(function(field) {
        return normalizeApprovalText_(sheet.getRange(candidate, columns[field]).getDisplayValue()) !== '';
      });
      if (hasContent) sequence++;
    }
  }
  return approvalFingerprint_(key, values, sequence, optionalValues);
}

function approveActiveRows() { reviewActiveRows_('Approved', ''); }

/**
 * 責任編輯代老師核可（feature 076 第 3.3 節）。先檢查欄位，再依序問代稱、留言連結、id 短碼清單。
 * 任一項不符就中止，此時還沒有寫入任何格。短碼比對在鎖定後、對快照執行。
 */
function approveActiveRowsWithSignoff() {
  const sheet = SpreadsheetApp.getActiveSheet();
  if (SIGNOFF_SHEETS.indexOf(sheet.getName()) < 0) throw new Error('這個分頁不支援老師簽核。適用分頁：' + SIGNOFF_SHEETS.join('、') + '。');
  requireSignoffColumns_(resolveApprovalHeaders_(sheet));
  const labels = teacherLabels_();
  if (labels.length === 0) throw new Error('指令碼屬性 ' + TEACHER_LABELS_PROPERTY + ' 尚未設定老師代稱。');
  const ui = SpreadsheetApp.getUi();
  const label = promptSignoff_(ui, '輸入老師代稱：');
  if (label == null) return;
  if (labels.indexOf(label) < 0) throw new Error('老師代稱「' + label + '」不在清單內。');
  const ref = promptSignoff_(ui, '貼上老師那則留言的連結：');
  if (ref == null) return;
  if (!/^https?:\/\/\S+$/.test(ref)) throw new Error('留言連結必須是 http 或 https 開頭的網址，不可空白。');
  const list = promptSignoff_(ui, '貼上「id 短碼」清單，一列一行或以分號隔開，例如 h5 1a2b3c4d; h6 5e6f7a8b：');
  if (list == null) return;
  reviewActiveRows_('Approved', '', { label: label, ref: ref, codes: parseSignoffCodes_(list) });
}

function teacherLabels_() {
  return normalizeApprovalText_(PropertiesService.getScriptProperties().getProperty(TEACHER_LABELS_PROPERTY))
    .split(/[\n,，、]/).map(normalizeApprovalText_).filter(function(label) { return label !== ''; });
}

/** 回傳輸入文字；按取消時回傳 null。 */
function promptSignoff_(ui, message) {
  const response = ui.prompt('核可選取列（附老師簽核）', message, ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() !== ui.Button.OK) return null;
  return normalizeApprovalText_(response.getResponseText());
}

function requireSignoffColumns_(columns) {
  SIGNOFF_FIELDS.forEach(function(field) {
    if (columns[field] == null) throw new Error('缺少簽核欄位「' + field + '」。請先依 operations.md 建欄。');
  });
}

/** 「id 短碼」清單轉成 id → 短碼。列以換行或分號（; ；）分隔：對話框可能只有一行。同一 id 出現兩次就中止。 */
function parseSignoffCodes_(text) {
  const codes = {};
  normalizeApprovalText_(text).split(/[\n;；]/).forEach(function(line, index) {
    const parts = normalizeApprovalText_(line).split(/[\s,，]+/).filter(function(part) { return part !== ''; });
    if (parts.length === 0) return;
    if (parts.length !== 2) throw new Error('短碼清單第 ' + (index + 1) + ' 行格式不符，應為「id 短碼」：' + line);
    if (Object.prototype.hasOwnProperty.call(codes, parts[0])) throw new Error('短碼清單中 id「' + parts[0] + '」出現兩次。');
    codes[parts[0]] = parts[1].toLowerCase();
  });
  return codes;
}

/** 選取的每一列都必須在清單中恰好出現一次，短碼等於該列指紋前 8 字元；清單不可有選取範圍外的 id。 */
function checkSignoffCodes_(snapshots, codes) {
  const seen = {};
  snapshots.forEach(function(item) {
    if (!Object.prototype.hasOwnProperty.call(codes, item.id)) throw new Error('第 ' + item.row + ' 列（id ' + item.id + '）不在短碼清單中。');
    const expected = item.fingerprint.slice(0, SIGNOFF_SHORT_CODE_LENGTH);
    if (codes[item.id] !== expected) {
      throw new Error('第 ' + item.row + ' 列（id ' + item.id + '）的短碼不符：清單為 ' + codes[item.id] + '，目前版本為 ' + expected + '。');
    }
    seen[item.id] = true;
  });
  Object.keys(codes).forEach(function(id) {
    if (!seen[id]) throw new Error('短碼清單中的 id「' + id + '」不在選取範圍內。');
  });
}
function rejectActiveRows(reason) {
  const normalized = normalizeApprovalText_(reason);
  if (normalized === '') throw new Error('拒絕必須填寫退回原因。');
  reviewActiveRows_('Rejected', normalized);
}

/** 帶代碼的錯誤。選單只顯示訊息；Review 寫回把代碼（feature 080 第 3.6 節 X1–X13）回傳給 first officer。 */
function reviewError_(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function withDocumentLock_(fn) {
  const lock = LockService.getDocumentLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/**
 * 選單路徑：取得選取列號後交給共用核心。行為與 feature 076 相同。
 * signoff 只有「核可選取列（附老師簽核）」會傳入。
 */
function reviewActiveRows_(decision, reason, signoff) {
  withDocumentLock_(function() {
    const sheet = SpreadsheetApp.getActiveSheet();
    const columns = resolveApprovalHeaders_(sheet);
    if (signoff) requireSignoffColumns_(columns);
    const range = sheet.getActiveRange();
    const rows = Array.from({ length: range.getNumRows() }, function(_, index) { return range.getRow() + index; });
    if (rows.some(function(row) { return row < 2; })) throw new Error('不可核可標題列。');
    writeReviewRows_(sheet, columns, rows, decision, reason, {
      signoff: signoff ? { by: signoff.label, ref: signoff.ref } : null,
      check: signoff ? function(snapshots) { checkSignoffCodes_(snapshots, signoff.codes); } : null,
    });
  });
}

/**
 * 共用核心：快照、檢查、寫入、重讀、復原。呼叫者必須持有文件鎖。
 * 適用分頁上，不附老師的核可會清空三個簽核欄；拒絕不碰簽核欄。
 * 快照與復原範圍是 WRITABLE_REVIEW_FIELDS 加上存在的簽核欄。
 * options：
 *   signoff    { by, ref } 或 null
 *   check      function(snapshots)，寫入前的額外檢查（選單的短碼清單）
 *   expected   每一列預期的指紋（Review 寫回：審閱頁記錄的 sheet-fingerprint）
 *   dryRun     為真時做完全部檢查就回傳，不寫任何格
 *   afterWrite function(result)，寫入並確認 status 後執行；拋錯時一樣全部復原
 * 回傳 { actor, now, restoreFields, snapshots: [{ row, id, fingerprint, old, next }] }。
 */
function writeReviewRows_(sheet, columns, rows, decision, reason, options) {
  options = options || {};
  const signoffFields = SIGNOFF_SHEETS.indexOf(sheet.getName()) >= 0
    ? SIGNOFF_FIELDS.filter(function(field) { return columns[field] != null; }) : [];
  const restoreFields = WRITABLE_REVIEW_FIELDS.concat(signoffFields);
  const actor = normalizeApprovalText_(Session.getActiveUser().getEmail());
  if (actor === '') throw reviewError_('X12', '無法取得核可者身分。請確認 Apps Script 授權設定。');
  const now = new Date().toISOString();
  const snapshots = rows.map(function(row, index) {
    const values = sheet.getRange(row, 1, 1, sheet.getLastColumn()).getDisplayValues()[0];
    const fingerprint = normalizeApprovalText_(values[columns.current_fingerprint - 1]);
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) throw reviewError_('X11', '第 ' + row + ' 列沒有可核可的 current_fingerprint。');
    if (fingerprintForSheetRow_(sheet, columns, row) !== fingerprint) throw reviewError_('X11', '第 ' + row + ' 列的指紋公式與發布內容不符。');
    if (options.expected && options.expected[index] !== fingerprint) {
      throw reviewError_('X11', '第 ' + row + ' 列的內容與審閱頁不同：試算表版本 ' + fingerprint.slice(0, SIGNOFF_SHORT_CODE_LENGTH)
        + '，審閱頁版本 ' + String(options.expected[index]).slice(0, SIGNOFF_SHORT_CODE_LENGTH) + '。');
    }
    const old = restoreFields.map(function(field) { return sheet.getRange(row, columns[field]).getValue(); });
    return { row: row, id: normalizeApprovalText_(values[columns.id - 1]), fingerprint: fingerprint, old: old };
  });
  if (options.check) options.check(snapshots);
  snapshots.forEach(function(item) {
    const next = { review_decision: decision, review_fingerprint: item.fingerprint, reject_reason: reason };
    if (decision === 'Approved') {
      next.approved_by = actor;
      next.approved_at = now;
      next.approved_fingerprint = item.fingerprint;
      signoffFields.forEach(function(field) { next[field] = ''; });
      if (options.signoff) {
        next.signoff_by = options.signoff.by;
        next.signoff_ref = options.signoff.ref;
        next.signoff_fingerprint = item.fingerprint;
      }
    }
    item.next = next;
  });
  const result = { actor: actor, now: now, restoreFields: restoreFields, snapshots: snapshots };
  if (options.dryRun) return result;
  try {
    snapshots.forEach(function(item) {
      sheet.getRange(item.row, columns.review_decision).setValue('');
      Object.keys(item.next).forEach(function(field) {
        if (field !== 'review_decision') sheet.getRange(item.row, columns[field]).setValue(item.next[field]);
      });
    });
    SpreadsheetApp.flush();
    const changed = snapshots.some(function(item) {
      return normalizeApprovalText_(sheet.getRange(item.row, columns.current_fingerprint).getDisplayValue()) !== item.fingerprint;
    });
    if (changed) throw reviewError_('X11', '審核期間內容已變更。所有審核欄位已復原。');
    snapshots.forEach(function(item) { sheet.getRange(item.row, columns.review_decision).setValue(decision); });
    SpreadsheetApp.flush();
    const expectedStatus = decision === 'Approved' ? 'Approved' : 'Rejected';
    if (snapshots.some(function(item) { return sheet.getRange(item.row, columns.status).getDisplayValue() !== expectedStatus; })) {
      throw reviewError_('X11', '狀態公式未產生 ' + expectedStatus + '。所有審核欄位已復原。');
    }
    if (options.afterWrite) options.afterWrite(result);
  } catch (error) {
    snapshots.forEach(function(item) {
      restoreFields.forEach(function(field, index) { sheet.getRange(item.row, columns[field]).setValue(item.old[index]); });
    });
    SpreadsheetApp.flush();
    throw error;
  }
  return result;
}

// ---------------------------------------------------------------------------
// Review 核可寫回（feature 080）
// ---------------------------------------------------------------------------

/**
 * 由 first officer 經 scripts.run 呼叫，執行者是 owner 的 Google 帳號。
 * request：{ batchId, dryRun, sheet, rows: [{ key, fingerprint }], signoff: { by, ref } 或 null,
 *            source: { briefing, version, rev, decisionAt } }
 * 回傳：{ ok, batchId, dryRun, written: [{ key, row, fields }], refused: { code, message } 或 null }
 * 一次呼叫是一篇：全部列寫入，或全部不寫。
 */
function approveRowsFromReview(request) {
  const batchId = request && typeof request.batchId === 'string' ? request.batchId : '';
  try {
    return withDocumentLock_(function() { return approveRowsFromReviewLocked_(request); });
  } catch (error) {
    return {
      ok: false, batchId: batchId, dryRun: Boolean(request && request.dryRun), written: [],
      refused: { code: (error && error.code) || 'X12', message: String((error && error.message) || error) },
    };
  }
}

function approveRowsFromReviewLocked_(request) {
  checkWritebackRequest_(request);
  const spreadsheet = writebackSpreadsheet_();
  const sheet = spreadsheet.getSheetByName(request.sheet);
  if (!sheet) throw reviewError_('X8', '找不到分頁「' + request.sheet + '」。');
  let columns;
  try {
    columns = resolveApprovalHeaders_(sheet);
    if (SIGNOFF_SHEETS.indexOf(request.sheet) >= 0) requireSignoffColumns_(columns);
  } catch (error) {
    throw reviewError_('X8', error.message);
  }
  const signoff = checkWritebackSignoff_(request);
  const keyField = request.sheet === 'site_tldr' ? 'order' : 'id';
  const rows = request.rows.map(function(item) { return findRowByKey_(sheet, columns, keyField, item.key); });
  const log = writebackLogSheet_(spreadsheet);
  if (writebackLogRows_(log, request.batchId).length > 0) throw reviewError_('X12', '批次編號 ' + request.batchId + ' 已經用過。');
  const result = writeReviewRows_(sheet, columns, rows, 'Approved', '', {
    signoff: signoff,
    expected: request.rows.map(function(item) { return item.fingerprint; }),
    dryRun: Boolean(request.dryRun),
    afterWrite: function(written) { appendWritebackLog_(log, request, written); },
  });
  return {
    ok: true, batchId: request.batchId, dryRun: Boolean(request.dryRun), refused: null,
    written: result.snapshots.map(function(item, index) {
      return { key: request.rows[index].key, row: item.row, fields: item.next };
    }),
  };
}

/** 請求格式。格式不符一律不寫，不猜。 */
function checkWritebackRequest_(request) {
  const fail = function(message) { throw reviewError_('X12', '請求格式不符：' + message); };
  if (!request || typeof request !== 'object') fail('不是物件。');
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{7,99}$/.test(String(request.batchId || ''))) fail('batchId。');
  if (REVIEW_WRITEBACK_SHEETS.indexOf(request.sheet) < 0) fail('sheet 必須是 ' + REVIEW_WRITEBACK_SHEETS.join('、') + '。');
  if (!Array.isArray(request.rows) || request.rows.length === 0 || request.rows.length > 20) fail('rows 必須有 1 到 20 列。');
  const seen = {};
  request.rows.forEach(function(item) {
    const key = normalizeApprovalText_(item && item.key);
    if (key === '' || key.length > 40) fail('rows[].key。');
    if (seen[key]) fail('rows[].key「' + key + '」重複。');
    seen[key] = true;
    if (!/^[a-f0-9]{64}$/.test(String(item.fingerprint || ''))) fail('rows[].fingerprint 必須是 64 字元十六進位。');
  });
  const source = request.source || {};
  if (!/^briefing:[0-9a-f]{32}$/.test(String(source.briefing || ''))) fail('source.briefing。');
  if (!/^[1-9][0-9]*$/.test(String(source.version || ''))) fail('source.version。');
  if (!/^sha256:[0-9a-f]{64}$/.test(String(source.rev || ''))) fail('source.rev。');
  if (source.decisionAt && !isApprovalIsoUtc_(String(source.decisionAt))) fail('source.decisionAt。');
}

function isReviewSignoffRef_(ref) {
  const text = String(ref == null ? '' : ref);
  return REVIEW_SIGNOFF_REF_PATTERN.test(text) && !/http/i.test(text) && text.indexOf('/r/') < 0 && text.indexOf('#') < 0;
}

/** T1 必須附老師簽核，T2 與 site_tldr 不可附（沒有簽核欄，076 D-4）。 */
function checkWritebackSignoff_(request) {
  const required = SIGNOFF_SHEETS.indexOf(request.sheet) >= 0;
  const signoff = request.signoff;
  if (!required) {
    if (signoff != null) throw reviewError_('X10', '分頁「' + request.sheet + '」沒有簽核欄，不接受老師簽核。');
    return null;
  }
  if (!signoff || typeof signoff !== 'object') throw reviewError_('X10', '分頁「' + request.sheet + '」必須附老師簽核。');
  const by = normalizeApprovalText_(signoff.by);
  const ref = normalizeApprovalText_(signoff.ref);
  const labels = teacherLabels_();
  if (labels.length === 0) throw reviewError_('X10', '指令碼屬性 ' + TEACHER_LABELS_PROPERTY + ' 尚未設定老師代稱。');
  const names = by.split('、').map(normalizeApprovalText_);
  if (by === '' || names.some(function(name) { return labels.indexOf(name) < 0; })) {
    throw reviewError_('X10', 'signoff_by「' + by + '」有不在代稱清單內的名稱。');
  }
  if (!isReviewSignoffRef_(ref)) throw reviewError_('X10', 'signoff_ref 格式不符，或含連結。');
  return { by: by, ref: ref };
}

/** 以 id（site_tldr 用 order）找列。找不到或重複就拒絕。不接受列號。 */
function findRowByKey_(sheet, columns, keyField, key) {
  const wanted = normalizeApprovalText_(key);
  const matches = [];
  for (let row = 2; row <= sheet.getLastRow(); row++) {
    if (normalizeApprovalText_(sheet.getRange(row, columns[keyField]).getDisplayValue()) === wanted) matches.push(row);
  }
  if (matches.length === 0) throw reviewError_('X9', '分頁「' + sheet.getName() + '」找不到 ' + keyField + '「' + wanted + '」。');
  if (matches.length > 1) throw reviewError_('X9', '分頁「' + sheet.getName() + '」的 ' + keyField + '「' + wanted + '」出現 ' + matches.length + ' 次（第 ' + matches.join('、') + ' 列）。');
  return matches[0];
}

function writebackSpreadsheet_() {
  const active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  const id = PropertiesService.getScriptProperties().getProperty(WRITEBACK_SPREADSHEET_PROPERTY);
  if (!id) throw reviewError_('X12', '取不到試算表。請設定指令碼屬性 ' + WRITEBACK_SPREADSHEET_PROPERTY + '。');
  return SpreadsheetApp.openById(id);
}

/** 紀錄分頁由擁有者先建好並設保護（operations.md）。缺分頁或標題不符就不寫。 */
function writebackLogSheet_(spreadsheet) {
  const log = spreadsheet.getSheetByName(WRITEBACK_LOG_SHEET);
  if (!log) throw reviewError_('X12', '缺少「' + WRITEBACK_LOG_SHEET + '」分頁。請先依 operations.md 建立。');
  const headers = log.getRange(1, 1, 1, WRITEBACK_LOG_FIELDS.length).getDisplayValues()[0].map(normalizeApprovalText_);
  if (headers.join('\n') !== WRITEBACK_LOG_FIELDS.join('\n')) {
    throw reviewError_('X12', '「' + WRITEBACK_LOG_SHEET + '」分頁的標題列必須依序為 ' + WRITEBACK_LOG_FIELDS.join(', ') + '。');
  }
  return log;
}

/** 回傳該批次的紀錄：[{ logRow, record }]，record 以 WRITEBACK_LOG_FIELDS 為鍵。 */
function writebackLogRows_(log, batchId) {
  const out = [];
  for (let row = 2; row <= log.getLastRow(); row++) {
    const values = log.getRange(row, 1, 1, WRITEBACK_LOG_FIELDS.length).getDisplayValues()[0];
    if (values[0] !== batchId) continue;
    const record = {};
    WRITEBACK_LOG_FIELDS.forEach(function(field, index) { record[field] = values[index]; });
    out.push({ logRow: row, record: record });
  }
  return out;
}

/** 格子的值轉成紀錄用的文字。 */
function cellText_(value) {
  if (value instanceof Date) return value.toISOString();
  return value == null ? '' : String(value);
}

/** 每一格一筆。以純文字格式寫入，避免舊值以「=」開頭時變成公式。 */
function appendWritebackLog_(log, request, result) {
  const lines = [];
  result.snapshots.forEach(function(item, index) {
    result.restoreFields.forEach(function(field, fieldIndex) {
      lines.push([
        request.batchId, result.now, request.sheet, normalizeApprovalText_(request.rows[index].key), String(item.row),
        item.fingerprint, request.source.briefing, String(request.source.version), request.source.rev,
        String(request.source.decisionAt || ''), field, cellText_(item.old[fieldIndex]), cellText_(item.next[field]), '',
      ]);
    });
  });
  const range = log.getRange(log.getLastRow() + 1, 1, lines.length, WRITEBACK_LOG_FIELDS.length);
  range.setNumberFormat('@');
  range.setValues(lines);
  SpreadsheetApp.flush();
}

/**
 * 退回一個批次（feature 080 第 3.7 節）。只還原「目前值仍等於當時寫入值」的格；
 * 寫入後被改過的格不動，列在 skipped。紀錄分頁該批每一筆寫上 undone_at。
 * request：{ batchId }。回傳：{ ok, batchId, restored, skipped, status, refused }。
 */
function undoReviewWriteback(request) {
  const batchId = request && typeof request.batchId === 'string' ? request.batchId : '';
  try {
    return withDocumentLock_(function() { return undoReviewWritebackLocked_(batchId); });
  } catch (error) {
    return {
      ok: false, batchId: batchId, restored: [], skipped: [], status: [],
      refused: { code: (error && error.code) || 'X12', message: String((error && error.message) || error) },
    };
  }
}

function undoReviewWritebackLocked_(batchId) {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{7,99}$/.test(batchId)) throw reviewError_('X12', '請求格式不符：batchId。');
  const spreadsheet = writebackSpreadsheet_();
  const log = writebackLogSheet_(spreadsheet);
  const entries = writebackLogRows_(log, batchId);
  if (entries.length === 0) throw reviewError_('U1', '紀錄分頁沒有批次 ' + batchId + '。');
  const pending = entries.filter(function(entry) { return entry.record.undone_at === ''; });
  if (pending.length === 0) throw reviewError_('U2', '批次 ' + batchId + ' 已經退回過。');
  const now = new Date().toISOString();
  const restored = [];
  const skipped = [];
  const targets = {};
  const undoneColumn = WRITEBACK_LOG_FIELDS.indexOf('undone_at') + 1;
  pending.forEach(function(entry) {
    const rec = entry.record;
    const skip = function(reason) {
      skipped.push({ key: rec.row_key, field: rec.field, reason: reason });
      log.getRange(entry.logRow, undoneColumn).setValue('skipped ' + now);
    };
    const sheet = spreadsheet.getSheetByName(rec.sheet);
    if (!sheet) return skip('找不到分頁');
    let columns;
    let row;
    try {
      columns = resolveApprovalHeaders_(sheet);
      row = findRowByKey_(sheet, columns, rec.sheet === 'site_tldr' ? 'order' : 'id', rec.row_key);
    } catch (error) {
      return skip(error.message);
    }
    if (columns[rec.field] == null) return skip('找不到欄位');
    const cell = sheet.getRange(row, columns[rec.field]);
    if (cellText_(cell.getValue()) !== rec.new_value) return skip('寫入後已被改過');
    cell.setValue(rec.old_value);
    restored.push({ key: rec.row_key, field: rec.field });
    log.getRange(entry.logRow, undoneColumn).setValue(now);
    targets[rec.sheet + '\n' + rec.row_key] = { sheet: sheet, columns: columns, row: row, key: rec.row_key };
  });
  SpreadsheetApp.flush();
  const status = Object.keys(targets).map(function(name) {
    const target = targets[name];
    return { key: target.key, status: target.sheet.getRange(target.row, target.columns.status).getDisplayValue() };
  });
  return { ok: true, batchId: batchId, restored: restored, skipped: skipped, status: status, refused: null };
}
