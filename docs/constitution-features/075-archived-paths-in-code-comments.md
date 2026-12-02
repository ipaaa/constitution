---
id: 075
title: 程式註解與歷史檔中已封存票的舊路徑
status: implement
source: 069 verify V-1；captain 2026-09-30 決定另開小票
started: 2026-12-02T20:31:06Z
completed:
verdict:
score:
worktree: .worktrees/spacedock-ensign-075-archived-paths-in-code-comments
issue:
pr:
---

`064`、`050`、`070`、`068` 封存後，下列 5 處仍指向封存前的路徑。`node scripts/content-audit.mjs check` 的 M6 不掃這些位置，所以 `069` 的通過條件不受影響；讀者看不到，但讀程式註解的人會碰到斷掉的連結。

- `scripts/sync-content.mjs:558`
- `scripts/content-fingerprint.mjs:23`
- `tests/track2-case-ref-stance.test.mjs:16`
- `tests/threshold-analysis.test.mjs:1303`
- `docs/health-check/2026-09-03-editor-onboarding.md:481`（歷史記錄檔：追加補述，不改寫原文）

行號以 `069` verify 當時（`86ee71d`）為準；施工時重新定位。

範圍只有改路徑，不動程式行為。**前置：`069` 合併之後**（069 已改過其他相關路徑）。

## 範圍變更（2026-12-02）

**來源**：captain 2026-12-02 於 chat 選項 1「併進 075」。

`080` 於 `5e82b15`（2026-12-01，merge guard）封存後，current main 的 `node scripts/content-audit.mjs check` 多出 3 筆 M6，併入本票：

- `docs/content-pipeline/design.md:904`
- `docs/content-pipeline/operations.md:123`
- `docs/content-pipeline/operations.md:254`

三處都連 `../constitution-features/080-review-signoff-writeback.md`，現址 `_archive/`。附帶條件：本票可記錄重複成因並提選項，**不得新增常設檢查或 lint**（需 captain 另行核准）。

## Design

基準：main `a254eb0`（2026-12-02）。所有行號在此基準以 `command grep` 實測；施工時以下列 grep 重新定位，不信行號。

### 一、逐處重驗（current main）

| # | 位置 | 舊目標 | 正確目標（已確認檔案存在、所引章節存在） | 文件狀態 | 做法 |
|---|---|---|---|---|---|
| 1 | `scripts/sync-content.mjs:561`（原記 558，已漂移 +3） | `docs/constitution-features/070-sync-csv-loading-snapshot.md` | `docs/constitution-features/_archive/070-sync-csv-loading-snapshot.md` | 程式註解 | 改路徑 |
| 2 | `scripts/content-fingerprint.mjs:23` | `…/064-track2-case-ref-stance-columns.md` | `…/_archive/064-track2-case-ref-stance-columns.md`（第二節方案 C 在 :328） | 程式註解 | 改路徑 |
| 3 | `tests/track2-case-ref-stance.test.mjs:16` | `…/064-track2-case-ref-stance-columns.md` | `…/_archive/064-track2-case-ref-stance-columns.md`（第七節） | 程式註解 | 改路徑 |
| 4 | `tests/threshold-analysis.test.mjs:1303` | `…/threshold-page-voided-quorum-current.md` | `…/_archive/threshold-page-voided-quorum-current.md`（id 068；5.2 在 :402） | 程式註解 | 改路徑 |
| 5 | `docs/health-check/2026-09-03-editor-onboarding.md:481` | `../constitution-features/050-ssot-approval-deployment.md` | `../constitution-features/_archive/050-ssot-approval-deployment.md`（〈部署窗口記錄（續二）〉在 :7875） | **record** | 原行不動，文末〈補述〉追加一節 |
| 6 | `docs/content-pipeline/design.md:904` | `../constitution-features/080-review-signoff-writeback.md` | `../constitution-features/_archive/080-review-signoff-writeback.md` | plan | 改路徑 |
| 7 | `docs/content-pipeline/operations.md:123` | 同上 | 同上（第三節） | evergreen | 改路徑 |
| 8 | `docs/content-pipeline/operations.md:254` | 同上 | 同上 | evergreen | 改路徑 |

第 1–4、6–8 處：每行把 Markdown 顯示文字與 href（或註解內的純路徑）中的 `constitution-features/` 改為 `constitution-features/_archive/`，其餘位元組不動。前例：`069` 的 `70c5c7e` 用同樣方式改 `design.md` 修訂紀錄內的連結，未加補述；本票沿用。

第 5 處的補述格式比照該檔既有的 `### 2026-09-29 —— 正式 SSOT 部署後（feature 050）`：新增 `### 2026-12-XX —— 連結更正（feature 075）`，一句說明「上方第 481 行連到的 `050` 票已封存，現址為 [`../constitution-features/_archive/050-ssot-approval-deployment.md`](…)。原句保留。」補述內**不得逐字引用舊路徑**，以免下節的 grep 計數失真。

### 二、設計期新發現（不在 captain 指定範圍；請於 gate 裁定）

全 repo 掃描（`git ls-files`，排除 `_archive/` 與 `docs/constitution-features/` 本身，比對每個 `constitution-features/*.md` 是否存在）還找到 6 處同類斷鏈：

| # | 位置 | 舊目標 | 正確目標 | M6 報？ |
|---|---|---|---|---|
| 9 | `scripts/content-review/writeback.mjs:16` | `…/080-review-signoff-writeback.md` | `…/_archive/080-review-signoff-writeback.md`（3.6 在 :242） | 否（scripts 不在 M6 範圍） |
| 10 | `scripts/fetch-interpretation-counts.mjs:4` | `…/012-threshold-case-analysis.md` | `…/_archive/012-threshold-case-analysis.md` | 否 |
| 11 | `tests/threshold-analysis.test.mjs:11` | `…/012-threshold-case-analysis.md` | `…/_archive/012-threshold-case-analysis.md`（同檔 :143 的 `SPEC_PATH` 已是正確路徑） | 否 |
| 12 | `scripts/teacher-signoff.mjs:6` | `…/teacher-review-role-and-signoff.md` | `…/_archive/076-teacher-review-role-and-signoff.md`（封存後於 `373c857` 改名） | 否 |
| 13 | `docs/content-pipeline/gatekeeping.md:62` | 同上 | 同上 | **否，雖然 gatekeeping.md 是 evergreen**：M6 以 basename 找 `_archive/`，改名後的檔對不上 |
| 14 | `docs/content-pipeline/operations.md:112` | 同上 | 同上（3.3–3.6 在 :177、:186） | 同上 |

（`tests/content-audit.test.mjs:169–170` 的 `063-x.md` 是測試 fixture，故意不存在，排除。）

- **建議**：選 B，一併修。理由：改法、驗法與第 1–8 處完全相同；第 13、14 處在讀者會讀的 evergreen 文件裡，比程式註解更該修。
- **選項 A**（captain 指定範圍）：只修第 1–8 處，第 9–14 處另開票或 decline。
- 下方 AC 分兩組：AC-1～AC-4 對兩案都成立；AC-5 只在選 B 時成立。

### 三、重複成因（只記錄，不施工）

`080` 這次與 `069` 的 V-1 同一成因：**票在實作期間，讓 evergreen／plan 文件和程式註解連到自己的票檔；merge guard 封存時只搬檔，不改入站連結。**每封存一張被引用的票，就留一批斷鏈。另一個盲點：M6 以 basename 找 `_archive/` 內同名檔，封存後又改名（`076`）的票完全不報。

可選做法（**本票一項都不採用**；任何常設檢查或流程規則都需 captain 另行核准）：

1. 封存時由 FO 跑一次 `command grep -rn 'constitution-features/<slug>.md'`，同一個封存 commit 內改指 `_archive/`。成本低，但仰賴人記得。
2. 文件改用票號（`feature 080`）而非檔案連結；需要連結時只連 `_archive/` 以外不會移動的正本（如 `operations.md`）。改變寫作習慣，連結少了可點性。
3. 擴大 M6：掃 `scripts/`、`tests/`，並以 frontmatter `id` 對應改名的封存檔。屬於新增檢查，需另票。
4. 維持現狀，每累積一批開一張小票（即本票模式）。

### 四、元件、資料、響應式

無。本票不改 UI、元件、資料型別或程式行為；只改註解與文件中的路徑字串。

### 五、驗收條件

以下「舊路徑 grep」指：

```
command grep -rnE 'constitution-features/(070-sync-csv-loading-snapshot|064-track2-case-ref-stance-columns|threshold-page-voided-quorum-current|050-ssot-approval-deployment|080-review-signoff-writeback)\.md' scripts tests src docs/content-pipeline docs/health-check AGENTS.md
```

（`_archive/` 路徑的字串是 `constitution-features/_archive/…`，不會被此式命中。）

- **AC-1 M6 只剩 `/about`。** `node scripts/content-audit.mjs check` 的 M6 恰好一筆：`src/app/about/page.tsx:38`（M4／M5 的既有失敗不屬本票，數量不變：M4=1、M5=2）。
  Verified by: 實跑 `node scripts/content-audit.mjs check 2>&1 | command grep '^M6'`，輸出一行且為 `/about:38`。
  會讓它失敗的改動：把第 6、7、8 處任一行的 `_archive/` 拿掉（M6 回到 2 筆以上）。
- **AC-2 舊路徑 grep 只剩 record 原句。** 選 B：上列 grep 恰好輸出一行：`docs/health-check/2026-09-03-editor-onboarding.md:481`。選 A：恰好兩行，另一行是範圍外的第 9 處 `scripts/content-review/writeback.mjs:16`。兩案下第 1–4、6–8 處皆為 0。基準 `a254eb0` 實跑此式輸出 9 行（第 1–9 處），證明此式抓得到每一處。
  Verified by: 實跑上列 grep，`| wc -l` 為 1（選 A 為 2），且含 :481。另對 8 個 old path 各跑一次 `command grep -rnF '<old>' scripts tests src docs/content-pipeline docs/health-check`，070／064／068／080 為 0，050 為 1（:481）。
  會讓它失敗的改動：任一處漏改（計數 >1）；或在補述中逐字寫出舊路徑（計數 2）；或改寫 :481（計數 0，同時違反 AC-3）。
- **AC-3 record 只追加。** `git diff <base>..HEAD -- docs/health-check/2026-09-03-editor-onboarding.md` 只有 `+` 行、無 `-` 行，且新增行都在原檔末行（481）之後；新增內容含 `_archive/050-ssot-approval-deployment.md`。
  Verified by: `git diff --numstat` 的刪除數為 0；`command grep -c '_archive/050-ssot-approval-deployment.md'` 該檔 ≥ 1。
  會讓它失敗的改動：直接改 :481 的連結（刪除數 1）。
- **AC-4 新目標都存在，行為不變。** 每處新連結解析後的檔案存在；`git diff` 在 `.mjs` 檔只動註解行；`node --test tests/` 結果與基準相同。
  Verified by: 對 diff 中每個新 `_archive/` 路徑跑 `test -f`；`git diff -U0 -- '*.mjs'` 的每個 `+`／`-` 行皆以 `//` 或 ` *` 開頭；測試前後通過數相同。
  會讓它失敗的改動：路徑拼錯（`test -f` 失敗）；誤動任何非註解行。
- **AC-5（僅選 B）改名與 M6 範圍外的 6 處。** `command grep -rnE 'constitution-features/(012-threshold-case-analysis|teacher-review-role-and-signoff)\.md' scripts tests src docs/content-pipeline docs/health-check AGENTS.md` 輸出 0 行；`command grep -rnF 'constitution-features/080-review-signoff-writeback.md' scripts` 輸出 0 行（已含於 AC-2 的 grep）。
  Verified by: 實跑兩式皆 0 行；第 12–14 處新目標 `test -f docs/constitution-features/_archive/076-teacher-review-role-and-signoff.md` 成立。
  會讓它失敗的改動：第 13 處改成 `_archive/teacher-review-role-and-signoff.md`（不帶 076，檔案不存在；grep 也仍會命中）。

### 六、預期改動檔案與行數

| 檔 | 選 A | 選 B | 容差 |
|---|---|---|---|
| `scripts/sync-content.mjs` | 1 行改 | 同 | 0 |
| `scripts/content-fingerprint.mjs` | 1 行改 | 同 | 0 |
| `tests/track2-case-ref-stance.test.mjs` | 1 行改 | 同 | 0 |
| `tests/threshold-analysis.test.mjs` | 1 行改 | 2 行改 | 0 |
| `docs/content-pipeline/design.md` | 1 行改 | 同 | 0 |
| `docs/content-pipeline/operations.md` | 2 行改 | 3 行改 | 0 |
| `docs/health-check/2026-09-03-editor-onboarding.md` | +4～8 行，0 刪 | 同 | 刪除必為 0 |
| `scripts/content-review/writeback.mjs`、`scripts/fetch-interpretation-counts.mjs`、`scripts/teacher-signoff.mjs`、`docs/content-pipeline/gatekeeping.md` | 不動 | 各 1 行改 | 0 |

語意改動：無。所有改動都是同一字串替換（插入 `_archive/`，第 12–14 處另加 `076-` 前綴），加上一節 record 補述。

### 七、文件影響

**現在更新**

- `docs/constitution-features/075-archived-paths-in-code-comments.md`（本檔）：記錄範圍變更與本設計。已定方向：上表各處改指 `_archive/`；**尚未實作**，main 上 8（或 14）處仍是舊路徑。驗證目標：AC-1～AC-4（選 B 加 AC-5）。

**實作後更新**

- `docs/content-pipeline/design.md`、`docs/content-pipeline/operations.md`（選 B 另含 `docs/content-pipeline/gatekeeping.md`）：只改連結路徑，比照 `70c5c7e` 原地改，不加補述（連結更正不改變任何陳述）。
- `docs/health-check/2026-09-03-editor-onboarding.md`：`record`，**只在文末〈補述〉追加一節**，第 481 行原文不改寫。

**不更新**

- `docs/INDEX.md`：沒有新增或刪除文件；`069` 改連結時也未動〈最後查核〉欄，比照。
- `scripts/content-audit.mjs`、`AGENTS.md`、workflow README：第三節的成因與選項只記在本票，不新增常設檢查、lint 或流程規則（captain 2026-12-02 附帶條件）。
- 已封存的票檔（`_archive/` 下的 069、080 等）：封存檔不改。

## Stage Report: design

- DONE: Scope covers the original 5 code-comment/history locations plus the 3 new M6 findings left by 080's archive (docs/content-pipeline/design.md:904, operations.md:123, operations.md:254), each re-verified on current main with its correct _archive/ target.
  Design 第一節表列 8 處，皆在 `a254eb0` 以 `command grep` 實測、`_archive/` 目標檔與所引章節確認存在；sync-content 行號漂移 558→561；範圍變更與來源記於〈範圍變更（2026-12-02）〉。
- DONE: Acceptance criteria are falsifiable: after implement, `node scripts/content-audit.mjs check` reports M6 only for src/app/about/page.tsx:38, and a grep for each old path returns 0; name the edit that would flip each.
  AC-1～AC-5 各附 Verified by 與會翻轉的改動；舊路徑 grep 在基準實跑輸出 9 行（證明抓得到）；record 原句 :481 依規保留，故 050 計數定為 1 而非 0，已明寫。
- DONE: Documentation impact split into 現在更新 / 實作後更新 / 不更新, with record-status docs fixed only by appended 補述, never rewritten.
  第七節；editor-onboarding.md 只追加補述（AC-3 以 diff 刪除數 0 驗證），plan/evergreen 比照 `70c5c7e` 原地改連結。

### Summary

依 captain 2026-12-02 範圍變更，把 080 封存留下的 3 筆 M6 併入，連同原 5 處在 current main 重驗並定出 `_archive/` 目標。全 repo 掃描另找到 6 處同類斷鏈（含 080 的 writeback.mjs 註解、012 兩處、以及 076 封存後改名導致 M6 漏報的 gatekeeping.md:62／operations.md:112 等 3 處），列為 gate 待裁定的選項 B（建議）。重複成因與四個選項只記錄，不新增常設檢查。
