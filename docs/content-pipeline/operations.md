# 內容產線操作手冊

**狀態**：evergreen
**最後查核**：2026-11-25（feature 080 implement：新增〈Review 核可寫回〉；〈核可與拒絕〉〈錯誤與復原〉〈驗證〉追加補述）
**適用範圍**：repo 內已實作的版本綁定流程。正式 SSOT 尚未部署。

> ⚠️ **2026-09-29 補述：上一行「正式 SSOT 尚未部署」已不成立。**
> 正式 SSOT 已於 2026-09-29 套用八個審核欄位、公式、Apps Script 與 12 個保護範圍（feature 050 部署窗口 S1–S9）。
> 見下方〈正式 SSOT 部署〉。原句保留。

## 安全邊界

- 不要在部署或 `npm run build` 中執行同步。
- 不要手改 `src/data/*.json`。
- 不要把正式 SSOT URL 或帳號 email 寫進 repo。
- 兩帳號隔離 probe 完成前，不要把 Apps Script 套到正式 SSOT。
- 不要批次替舊列補造指紋。部署後要逐列重新核可。

> ⚠️ **2026-09-29 補述：上面第 4 點（兩帳號 probe 的但書）的前提已解除。**
> 兩帳號隔離 probe 已於 2026-09-21 完成（feature 044，`verdict: PASSED`）。
> Apps Script 已於 2026-09-29 套到正式 SSOT。原句保留。
> 查證：`grep -m2 -E '^(status|verdict):' docs/constitution-features/_archive/044-approval-permission-two-account-probe.md`。

## 隔離表部署

1. 在隔離測試表建立八個審核欄位。
2. 把 `scripts/apps-script/approval-workflow.gs` 與 `appsscript.json` 加入綁定式 Apps Script 專案。
3. 重新載入試算表，開啟 `Review` 選單。
4. 在三個發布分頁執行「安裝／更新公式」。
5. 保護 `status`、`current_fingerprint` 與其餘審核欄位。
6. 只讓責任編輯可修改審核欄位。

八個欄位是 `status`、`review_decision`、`review_fingerprint`、`approved_by`、
`approved_at`、`approved_fingerprint`、`current_fingerprint` 與 `reject_reason`。

## 正式 SSOT 部署

**已完成**：2026-09-29，feature 050 部署窗口 S1–S9。完整 runbook、實測證據與逐步驗收見
[`../constitution-features/_archive/050-ssot-approval-deployment.md`](../constitution-features/_archive/050-ssot-approval-deployment.md)。
本節只收編日後會再用到的規則。

### 欄位位置（2026-09-29 讀取發布版 CSV 標題列，歷史讀數）

| 分頁 | 欄數 | 審核欄位與 `chapter` 的位置 |
|---|---|---|
| `Track 1_history` | 18 | `J` `status`、`K` `chapter`、`L`–`Q` 六個審核欄、`R` `current_fingerprint` |
| `Track 2_discussion` | 21 | `I` `status`、`M` `owl_depth_comment`、`N` `full_content`、`O`–`T` 六個審核欄、`U` `current_fingerprint` |
| `site_tldr` | 12 | `D` `status`、`F`–`K` 六個審核欄、`L` `current_fingerprint` |

要看現況，讀發布版 CSV 的第一列。不要引用上表的欄號當現況。

### 保護範圍（12 個）

| 分頁 | A 類：公式欄（只有 captain） | B 類：審核欄（只有責任編輯） | C 類：標題列（只有 captain） |
|---|---|---|---|
| `Track 1_history` | `J2:J`、`R2:R` | `L2:Q` | `A1:R1` |
| `Track 2_discussion` | `I2:I`、`U2:U` | `O2:T` | `A1:U1` |
| `site_tldr` | `D2:D`、`L2:L` | `F2:K` | `A1:L1` |

- 12 個範圍都選「限制可編輯此範圍的使用者」。不可選「編輯這個範圍時顯示警告」。
- B 類選「自訂」並只勾責任編輯。選「只有你」會擋住 `Review` 選單。
- **Google 試算表把開放範圍存成 1000 列。** 例如 `R2:R` 會存成 `R2:R1000`。
  第 1001 列之後不受保護。任一分頁資料列接近 1000 列時，重設範圍的結束列。
- 驗收看行為，不看設定畫面。用不在任何允許名單內的帳號逐格試改，再用責任編輯帳號試改 B 類。
  擁有者不受保護範圍限制，擁有者自己測不出任何東西。

> **2026-11-17 補述（feature 076、079）：上表與「12 個」描述現況。〈老師簽核欄部署〉完成後變成 13 個；079 的審閱版本分頁也部署後變成 14 個。**
> 076 在 `Track 1_history` 加 B 類範圍 `S2:U`（三個簽核欄），並把 C 類標題列從 `A1:R1` 擴為 `A1:U1`。076 單獨部署：12 → 13。
> 079 新增「審閱版本」分頁，整個分頁保護，只有 captain。079 也部署後：13 → 14。
> 部署完成前，正式表仍是上表的 12 個。部署完成後，在本補述下追加「已完成（日期）」。原表保留。

### 新增欄位或分頁時的順序

1. 在試算表建欄。新欄一律先留白。
2. 確認分頁名稱逐字為 `Track 1_history`、`Track 2_discussion`、`site_tldr`。
3. 執行 `Review → 安裝／更新公式`，確認公式生效。
4. 設定或調整保護範圍，並做行為驗收。
5. 逐列重新核可。不要批次補造指紋。
6. 以不落地方式驗證同步：`CONTENT_OUTPUT_DIR` 指向暫存目錄，再比對 sha256 與 `id` 清單。
7. 通過後才做實際同步與 PR。

**順序不可反。** 程式要求的欄位比試算表多時，同步整份中止。

## 核可與拒絕

核可時，選取完整資料列，再執行 `Review → 核可選取列`。
程式會鎖定文件、保存目前指紋、核可者與 UTC 時間。
程式在寫入後重新讀取指紋。內容同時被修改時，程式會復原整批審核欄位。

拒絕時，執行 `Review → 拒絕選取列`，並輸入退回原因。
拒絕會更新最後審核決定與指紋，但保留最近一次 `approved_*` 稽核紀錄。

發布欄位一旦修改，公式會顯示 `Needs review`。
只改審核欄位不會改變內容指紋。

**補述（2026-11-17，feature 076）：`Review` 選單多一個項目 `核可選取列（附老師簽核）`。**
本段描述 repo 內的程式。正式表要等〈老師簽核欄部署〉完成才有這個項目。

- 適用分頁：只有 `Track 1_history`（captain 2026-11-17 決定）。
- 前置：老師已在該列 `content` 格留言「同意，版本 `xxxxxxxx`」。`xxxxxxxx` 是 `current_fingerprint` 的前 8 字元，稱為版本短碼。
- 責任編輯選取列，執行此項目，依序輸入三項：
  1. 老師代稱。必須在指令碼屬性 `TEACHER_SIGNOFF_LABELS` 的清單內。
  2. 老師那則留言的連結。在試算表留言的「⋮」選單取得該則留言的連結（介面文字以實際畫面為準）。必須是 `http` 或 `https` 開頭。
  3. `id 短碼` 清單，一列一行，或寫成一行以 `;`、`；` 隔開，例如 `h5 1a2b3c4d; h6 5e6f7a8b`。選取的每一列都要恰好出現一次，不可有選取範圍外的 `id`。
- 任一項不符，選單中止並指名原因。此時沒有寫入任何格。
- 通過後，選單與 `核可選取列` 同批寫入六個審核欄，另外寫入 `signoff_by`、`signoff_ref`、`signoff_fingerprint`。
  寫入後重讀指紋。內容同時被修改時，九個欄位全部復原。
- 一批只能有一位老師、一則留言連結。老師在一則留言同意多列時，可以一批處理。
- `核可選取列`（不附老師）在 `Track 1_history` 會**清空**三個簽核欄。這樣舊老師的名字不會留在新版本旁邊。
- `拒絕選取列` 不碰三個簽核欄。
- 同步把每一個 `Approved` 的 T1 列分成有效、失效、未簽三類，印在同步輸出的最後。**第一期只記錄，不擋發布。**
  規格見 [`../constitution-features/teacher-review-role-and-signoff.md`](../constitution-features/teacher-review-role-and-signoff.md) 第 3.3–3.6 節。

**補述（2026-11-25，feature 080）：核可改由 Spacedock Review 決定，first officer 寫回試算表。**
本段描述 repo 內的程式。正式表要等〈Review 核可寫回〉的一次性設定完成才能用。

- owner 在 Review 按 Approve。first officer 執行 `writeback plan`，列出這批要寫入的列。
- owner 在 Review 頁面確認簽核者都顯示「Signed-in person」，再回覆「同意寫入 <計畫編號>」。
- first officer 執行 `writeback apply`。程式經 Apps Script 寫入，與選單共用同一段寫入、檢查與復原程式。
- 寫入的欄與選單相同：六個審核欄；T1 另寫三個簽核欄。`approved_by` 仍是 owner 的 Google 帳號。
- `signoff_ref` 改寫 Review 證據字串，例如 `review briefing:<32 位十六進位> v2 ann:<annotation id>`。它不是連結。
- 選單三個項目（`核可選取列`、`核可選取列（附老師簽核）`、`拒絕選取列`）目前保留。拿掉的時機與步驟見〈Review 核可寫回〉第 5 段（captain 2026-11-25 的 D-2 決定）。
- 規格見 [`../constitution-features/080-review-signoff-writeback.md`](../constitution-features/080-review-signoff-writeback.md) 第三節。

## 權限與審核責任表

依 captain 2026-11-16 裁示：老師只審閱與簽核，不按核可；核可由責任編輯代按。
captain 2026-11-17 採用 feature 076 與 079 的 11 項預設決定，見 `076` 票〈Captain decisions (2026-11-17)〉。

**本節不寫人名與帳號。** 誰屬於哪個角色、老師的代稱，由 captain 維護。代稱存在 Apps Script 的指令碼屬性 `TEACHER_SIGNOFF_LABELS`。

本節描述〈老師簽核欄部署〉完成後的狀態。部署前，老師一列的權限以正式表的共用設定現況為準。

### 角色與 Google 試算表權限

| 角色 | Google 共用權限 | 保護範圍允許名單 | 一句話職責 |
|---|---|---|---|
| captain | 擁有者 | 自動涵蓋全部 | 設定權限與保護範圍；產生、寄送並登錄審閱檔；發起同步；看 PR 後合併 |
| 責任編輯 | 編輯者 | B 類（審核欄與簽核欄） | 修改內容；代老師按核可，寫入簽核紀錄 |
| 老師（審閱者） | 加註者 | 無 | 審閱 T1 內容；留言表示同意或要求修改 |
| 投稿者 | 編輯者 | 無 | 撰寫、修改內容 |
| 檢視者 | 檢視者 | 無 | 只讀 |
| 工程人員與 agent | 不需要試算表權限 | 無 | 依明確要求執行同步、開 PR；不改試算表 |

「加註者」是 Google 的權限名稱（英文介面為 Commenter）：可以看、可以留言，不可以改任何格。

### 角色 × 分頁 × 可做的事

| 角色 | `使用說明` | `Track 1_history` | `Track 2_discussion` | `site_tldr` | 審閱版本（079 部署後） |
|---|---|---|---|---|---|
| captain | 讀、改 | 讀、改內容、核可、拒絕、附老師簽核。不手改 A 類公式欄 | 讀、改內容、核可、拒絕 | 讀、改內容、核可、拒絕 | 讀、登錄 |
| 責任編輯 | 讀、改 | 讀、改內容、核可、拒絕、附老師簽核 | 讀、改內容、核可、拒絕 | 讀、改內容、核可、拒絕 | 讀 |
| 老師 | 讀、留言 | 讀、留言表示同意或要求修改。不改任何格、不按核可 | 讀、留言 | 讀、留言 | 讀 |
| 投稿者 | 讀 | 讀、改內容欄。改不到 A、B、C 類與簽核欄 | 同左 | 同左 | 讀 |
| 檢視者 | 讀 | 讀 | 讀 | 讀 | 讀 |

- `使用說明` 只有 captain 與責任編輯可改（captain 2026-11-17 決定）。分頁內容由 feature `077` 負責。
- 老師簽核只適用 `Track 1_history`。T2 與 `site_tldr` 是否加簽核，日後另行決定。
- 審閱版本分頁由 feature `079` 的部署建立，整個分頁只有 captain 可改。079 部署前，這一欄不適用。

### 審核責任

| 責任 | 負責角色 | 留下的紀錄 |
|---|---|---|
| 內容在法律上正確 | 老師 | 試算表留言（含版本短碼）；`signoff_by`、`signoff_ref`、`signoff_fingerprint` |
| 核可的版本就是老師同意的版本 | 責任編輯 | `approved_by`、`approved_at`、`approved_fingerprint`；選單比對版本短碼 |
| 核可紀錄沒有被竄改、指紋相符 | 同步程式（機械） | 同步輸出；不符時整份中止 |
| 老師看得到要審的內容 | captain | 產生審閱檔、以 email 附件寄送、在審閱版本分頁登錄（feature `079`） |
| 發布的 JSON 與預覽沒有看得見的錯 | captain | PR 的 diff 與合併紀錄 |
| 權限設定與行為測試 | captain | 測試紀錄（只記角色，不記 email） |

審閱順序（captain 2026-11-17 採用「順序 C」）：captain 寄審閱檔 → 老師看 → 老師在試算表留言同意 → 責任編輯執行一次 `核可選取列（附老師簽核）` → 同步 PR。

### 被什麼擋、擋不到什麼

- 老師改不到任何格：由加註者權限擋。部署後以加註者帳號實測。
- 投稿者改不到簽核欄：由 B 類保護範圍擋。
- 簽核綁錯版本：由選單的短碼比對與同步的指紋重算擋。
- **擋不到**：責任編輯貼錯另一位老師的留言連結。留言連結可回查，但沒有機械比對。
- **擋不到**：擁有者手打簽核欄的老師代稱。擁有者不受保護範圍限制。captain 2026-11-17 接受此風險，以 `signoff_ref` 回查補足。
- **第一期不擋**：同步不排除「`Approved` 但沒有有效簽核」的列。何時開始擋，等 feature `078` 的 T1 重審完成後再決定（captain 2026-11-17）。開關是程式常數，改它要開 PR。

## 老師簽核欄部署（feature 076）

**部署順序（captain 2026-11-19 決定，方案 (a)）：**

1. 合併 feature 076 的程式 PR。
2. 完成本節第 1–11 步，包括兩次不落地同步與簽核摘要的比對。
3. 之後才建立 feature `079` 的審閱版本分頁，並合併 079 的程式 PR。

理由：079 合併後，正式同步要求每一個已核可的 T1 列都登錄在審閱版本分頁。先合併 079，本節第 2、11 步的不落地同步會中止，無法比對 sha256 與簽核摘要。
第 12 步（共用給老師）不受這個順序限制。

**前置：feature 076 的程式 PR 已合併。順序反過來，同步會整份中止。**
試算表先有三欄、程式還不認得時，同步回報「對不到任何預期欄位」。程式先合併，同步才接受三個選填欄。

執行者是 captain。工程只在 captain 明確要求時執行不落地同步。每一步做完再做下一步。

1. 數一次 `Track 1_history` 中 `status` 為 `Approved` 的列數。記下這個數字。
2. 請工程跑一次不落地同步（指令見〈Track 2 加 `case_ref`／`stance` 兩欄〉），記下 `history.json` 的 sha256。
   這次輸出應有一行 `ℹ️ T1 沒有簽核欄，略過老師簽核摘要。`
3. 讀 `Track 1_history` 發布版 CSV 的第一列，確認 `current_fingerprint` 是最後一欄。2026-09-29 的讀數是 `R`。
4. 在 `current_fingerprint` 右側建三欄，逐字輸入標題，欄內留白：
   - `signoff_by （簽核老師）`
   - `signoff_ref （留言連結）`
   - `signoff_fingerprint （簽核版本）`
5. 新增 B 類保護範圍，涵蓋三欄（依 2026-09-29 讀數是 `S2:U`）。選「自訂」，只勾責任編輯。
6. 把 C 類標題列範圍從 `A1:R1` 擴為涵蓋新欄（依 2026-09-29 讀數是 `A1:U1`）。
7. 把新版 `scripts/apps-script/approval-workflow.gs` 整份貼進 Apps Script 專案並儲存。
8. 在 Apps Script 的「專案設定 → 指令碼屬性」新增 `TEACHER_SIGNOFF_LABELS`。值是老師代稱，以逗號或頓號分隔。
   代稱由 captain 決定，不寫進 repo。
9. 重新載入試算表。確認 `Review` 選單有四項：`安裝／更新公式`、`核可選取列`、`核可選取列（附老師簽核）`、`拒絕選取列`。
10. 做下方的三組行為測試。任一格不符就停下。依上方部署順序，此時 079 尚未部署，三組各少 079 那一格。
    另以責任編輯帳號做一次兩列批次的實機檢查，做完要還原：
    - 在指令碼屬性的代稱清單暫時加入 `部署測試`。
    - 在兩個 `Approved` 列的 `content` 格各留一則言，取得其中一則的連結。
    - 選取這兩列，執行 `核可選取列（附老師簽核）`：代稱填 `部署測試`，短碼清單寫成一行，以 `;` 隔開兩列。
    - 確認兩列的 `status` 仍是 `Approved`，三個簽核欄都有值，`signoff_fingerprint` 等於同列的 `current_fingerprint`。
    - 還原：對同兩列執行 `核可選取列`（不附老師），確認三個簽核欄清空。刪除兩則留言。從代稱清單移除 `部署測試`。
11. 再數一次 `Approved` 列數，必須與第 1 步相同。請工程再跑一次不落地同步：
    `history.json` 的 sha256 必須與第 2 步相同；簽核摘要必須是「有效 0 列、失效 0 列、未簽 N 列」，N 等於第 1 步的列數。
12. 以加註者身分把試算表共用給老師。原本是編輯者的老師，改為加註者。

**保護設定個數。** 本節完成後，加上 feature `079` 的審閱版本分頁，正式表共 **14 個**保護設定：

| 來源 | 個數 |
|---|---|
| feature 050 的 A／B／C 三類 | 12 |
| 本節第 5 步：T1 簽核欄 B 類範圍 | +1 |
| 本節第 6 步：T1 標題列擴大 | 0（同一個範圍） |
| feature 079：審閱版本分頁整頁保護 | +1 |
| **合計** | **14** |

**行為測試。** 方法沿用 feature 044 步驟 6 的逐格檢查。測試帳號不可以是擁有者。紀錄寫 UTC 時間、角色、逐格結果，不寫 email。
三組合計數字已含 feature `079` 的審閱版本分頁。079 尚未部署時，各減 1。
依部署順序，第 10 步先測不含 079 的格子：33、21、至少 6。079 的那一格在 079 部署時補測。兩次合計即為 34、22、至少 7。

| 測試帳號 | 原有格數 | 本節新增 | 079 新增 | 合計 |
|---|---|---|---|---|
| 投稿者 | 30（`050` S7-b） | T1 三個簽核欄各一格，預期擋 | 審閱版本一格，預期擋 | **34** |
| 責任編輯（反向測 B 類） | 18（`050` S7-d） | T1 三個簽核欄各一格，預期可改，改後立刻還原 | 審閱版本一格，預期**擋** | **22** |
| 加註者（老師角色） | 0 | 三分頁各一個內容欄（擋）、T1 一個簽核欄（擋）、T1 一則留言（可留）、`Review` 選單（看不到或執行失敗） | 審閱版本一格，預期擋 | **至少 7** |

- 責任編輯那組有一格預期「擋」。紀錄裡把它和其他預期「可改」的格子分開寫。
- 加註者測試可借用 feature 044 的第二個帳號，暫時改為加註者，測完移除。
- 加註者測試一併記下兩件未證明的事：加註者看不看得到 `Review` 選單；被刪除的留言在版本記錄中是否保留。

**回退**：三欄留白時，刪欄不影響同步。依序刪三欄、刪第 5 步的範圍、把標題列範圍改回原狀、貼回舊版 `.gs`。
已寫入的簽核欄不參與指紋，刪欄不會讓任何核可失效。

## Review 核可寫回（feature 080）

owner 在 Spacedock Review 核可後，first officer 把核可寫進試算表該列。owner 不必開試算表。
規格、拒絕代碼 X1–X13 與驗收條件見 [`../constitution-features/080-review-signoff-writeback.md`](../constitution-features/080-review-signoff-writeback.md)。
**寫入試算表不等於上線。** 上線仍要有人明確要求同步，跑完開 PR（〈同步〉）。

### 1. 前提

- **P-0：** `Track 1_history` 的 S1 標題必須是 `signoff_by（簽核老師）`。2026-11-25 讀到的是 `signoff_by3-ˇ（簽核老師）`。
  標題打錯時，同步整份中止，writeback 也拒絕（X8）。修正後，請工程以 `buildTrack1` 在記憶體解析 T1 發布版，必須 0 錯誤。
  **補述（2026-11-30）：** S1 已修正。2026-11-30T21:18:56Z 以 GET 唯讀讀取 T1 發布版：S1 是 `signoff_by（簽核老師）`，`buildTrack1` 0 錯誤。P-0 已完成。原句保留。
- 審閱頁必須由新版 `render-t1.mjs`／`render-t2.mjs` 產生。新版會在 `index.md` 寫入 `sheet-fingerprint`，並在「給編輯」區印版本短碼。
  2026-11-25 發布的 v1 審閱頁沒有 `sheet-fingerprint`。這些頁要重新產生，再以 `revise` 更新同一連結，才能寫回（X5）。不可事後補記指紋。

### 2. 一次性設定（captain 執行；先在隔離表做一次）

1. 在試算表新增分頁 `審核寫回紀錄`。第一列逐字輸入 14 個標題，一格一個：
   `batch_id`、`written_at`、`sheet`、`row_key`、`sheet_row`、`fingerprint`、`briefing`、`version`、`rev`、`decision_at`、`field`、`old_value`、`new_value`、`undone_at`。
2. 保護整個 `審核寫回紀錄` 分頁，只有擁有者可改。不要把這個分頁發布到網路。
3. 把新版 `scripts/apps-script/approval-workflow.gs` 整份貼進 Apps Script 專案並儲存。
4. 在 Apps Script 專案設定，把專案改連到一個標準 GCP 專案。在該 GCP 專案啟用 Apps Script API，並建立「電腦版應用程式」OAuth 用戶端。
5. 在 Apps Script 選「部署 → 新增部署作業 → API 執行檔」，存取權選「只有我自己」。
6. 在本機 `.env.local` 加一行 `REVIEW_WRITEBACK_SCRIPT_ID=<指令碼 ID>`。指令碼 ID 不寫進 repo。
7. 在本機以 owner 帳號執行 `gws auth login`，授權 Apps Script API。
8. 在 `docs/content-review/signers.local.json`（不進 git）寫 Review 顯示名稱對老師代稱的對照，例如 `{"老師A": "老師甲"}`。
   代稱必須在指令碼屬性 `TEACHER_SIGNOFF_LABELS` 內。試算表的發布版是公開的，所以 `signoff_by` 只寫代稱，不寫真名。

**我不確定的事：** `appsscript.json` 目前只要求 `spreadsheets.currentonly`。經 API 執行時這個範圍夠不夠用，要在隔離表驗證。
不夠時，把範圍改為 `https://www.googleapis.com/auth/spreadsheets`，重新部署，並在本票記下結果。
經 API 執行時若取不到所屬試算表，在指令碼屬性加 `SSOT_SPREADSHEET_ID`。

### 3. 每一批的步驟

```bash
node scripts/content-review/writeback.mjs plan --approved          # 或列出 row id：plan h5 h6 d3
node scripts/content-review/writeback.mjs apply <計畫編號> --consent "<owner 的回覆原文>"
```

1. owner 在 Review 按 Approve。first officer 把決定記進該篇 `index.md`（`owner-decision: approve`）。
2. first officer 執行 `plan`。這一步只讀。輸出列出可寫入的篇、各節簽核者，與不寫入的篇及原因。計畫存在 `docs/content-review/writeback-plan.local.json`（不進 git）。
3. owner 在 Review 頁面看全部留言，確認清單上的簽核者都顯示「Signed-in person」。程式分不出留言者有沒有登入，這一步只能由 owner 確認。
4. owner 回覆「同意寫入 <計畫編號>」。要排除某幾篇，回覆「同意寫入 <計畫編號>，排除 h3、h5」。
5. first officer 執行 `apply`，`--consent` 帶 owner 的回覆原文。程式重做全部檢查。任一篇的結果與計畫不同，該篇不寫入。
6. 寫入成功的篇，程式在其 `index.md` 的 `## Review record` 追加一行，並在 `審核寫回紀錄` 每一格留一筆舊值與新值。
7. first officer 回報寫入幾篇、拒絕幾篇與原因、每篇的批次編號。

先只讀不寫時，執行 `apply <計畫編號> --dry-run`。Apps Script 持鎖做完全部檢查，回傳將寫入的值，不寫任何格。

### 4. 寫錯時怎麼回復

1. 執行 `node scripts/content-review/writeback.mjs undo <批次編號>`。只有 owner 要求時才執行。
   程式只還原「目前值仍等於當時寫入值」的格。寫入後被別人改過的格不動，列入回報。
2. 要查舊值，看試算表的版本記錄（檔案 → 版本記錄）。**不要整份還原舊版本**：那會連同其他人之後的內容修改一起退掉。
3. 不可手改 `status` 或 `current_fingerprint`。

### 5. 選單的去留（captain 2026-11-25 的 D-2 決定）

第一批 Review 寫入成功、且演練過一次 `undo` 之後，才拿掉選單的三個項目。拿掉之前，舊路照常可用。

1. 在 `approval-workflow.gs` 的 `onOpen` 刪掉三行：`核可選取列`、`核可選取列（附老師簽核）`、`拒絕選取列`，以及它們上方的 `addSeparator()`。函式本身保留。
2. 開一張 feature 票做這個改動，更新 `tests/teacher-signoff.test.mjs` 與 `tests/review-writeback.test.mjs` 的選單斷言。
3. 合併後把新版 `.gs` 貼進 Apps Script 專案，重新載入試算表，確認 `Review` 選單只剩 `安裝／更新公式`。
4. 要恢復時，把三行加回即可。擁有者也可以在 Apps Script 編輯器手動執行這三個函式，作為備援。

### 6. 隔離表驗證（captain 執行；不碰正式 SSOT）

方法比照 feature 044。測試表是正式表結構的複本，套用本節第 2 段的設定。
紀錄寫測試表 ID 的 sha256 前 12 字元、UTC 時間、角色、Apps Script execution ID。不寫 email 與網址。

| 步驟 | 做法 | 預期 | 對應 080 的 AC |
|---|---|---|---|
| V-1 | 在測試表選一列 T1、一列 T2，以 `apply` 寫入 | `status` 讀回 `Approved`；以 `buildTrack1`／`buildTrack2` 在記憶體解析測試表發布版 0 錯誤，076 摘要把 T1 列列為「有效」 | AC-5 |
| V-2 | 回覆不含計畫編號、回覆別的計畫編號、計畫後改內容，各執行一次 `apply` | 三次都不呼叫 Apps Script，紀錄分頁沒有新列 | AC-3 |
| V-3 | 以 `signoff_ref` 含 `https://` 的請求直接呼叫 `approveRowsFromReview` | 回 `X10`，沒有寫入任何格 | AC-7 |
| V-4 | 在 `apply` 寫入期間改該列 `content`；另一次暫時破壞 `status` 公式 | 兩次都回 `X11`；全部審核欄與簽核欄的值與寫入前相同 | AC-6 |
| V-5 | 寫入一次，手改其中一格，再 `undo` | 未改的格回到舊值；手改的格保持現值並列入回報；`status` 回到寫入前 | AC-8 |
| V-6 | 依〈老師簽核欄部署〉的行為測試，逐格比對 `核可選取列` 與 `核可選取列（附老師簽核）` | 結果與重構前相同 | AC-10 |
| V-7 | captain 同意後，在正式表執行一次 `apply --dry-run` | 版本記錄沒有新版本；回傳將寫入的值 | AC-9 |
| V-8 | 第一則真實留言出現後，唯讀執行一次 `subspace-relay-client feedback <連結> --json` | 在 080 票記下欄位結構（不記名字與連結），寫明能否分辨已登入 | AC-12（P-1） |

V-7 是讀取，但仍要 captain 先同意。V-8 之前，第二期（按 Approve 就自動寫入）不得開啟。

## Track 2 加 `case_ref`／`stance` 兩欄（feature 064 階段二）

前置：`064` 階段一的 PR 已合併。順序反過來，同步會中止。
兩欄的規則見 `design.md` 第二節〈發布欄位範圍〉。
執行者是 captain。每一步做完再做下一步。

1. 數一次 `Track 2_discussion` 中 `status` 為 `Approved` 的列數。記下這個數字。
2. 在 `current_fingerprint` 右側建兩欄。V1 輸入 `case_ref （判決字號，限下拉）`，W1 輸入 `stance （立場，限下拉）`。逐字輸入。
3. 設 V 欄資料驗證：下拉清單，選項為 `src/data/verified-case-refs.mjs` 的兩個鍵，逐字相同。選「拒絕輸入」。
4. 設 W 欄資料驗證：下拉清單，選項為 `支持`、`質疑`、`中立分析`。選「拒絕輸入」。
5. 新增保護範圍 `V2:W`。允許名單與審核欄位相同：責任編輯與擁有者。
6. 把標題列保護範圍從 `A1:U1` 擴為 `A1:W1`。
7. 把新版 `scripts/apps-script/approval-workflow.gs` 整份貼進 Apps Script 專案並儲存。
8. 在 `Track 2_discussion` 執行 `Review → 安裝／更新公式`。
9. 再數一次 `Approved` 列數。必須與第 1 步相同。不同就停下，回報工程。

工程在第 2 步之前與第 8 步之後各跑一次不落地同步。兩次都要印出 sha256，且兩個 `discussions.json` 的值相同。
在主 repo 根目錄執行：

```bash
OUT=$(mktemp -d); OUT=$(cd "$OUT" && pwd -P); REPO=$(pwd -P); CONTENT_OUTPUT_DIR="$OUT" node --env-file=.env.local "$REPO/scripts/sync-content.mjs"; test -s "$OUT/discussions.json" && shasum -a 256 "$OUT"/*.json
```

沒有印出 sha256 就是失敗，不可當成相同。錯誤訊息含「載入中…」或 `status` 為 `#NAME?` 時，重跑一次。

> ⚠️ **2026-09-29 補述（feature 070）：上一句寫的錯誤訊息已不會出現。** 同步現在遇到「載入中…」或 `#NAME?` 會自動重抓，最多 8 次。
> 重抓期間印出的 `⏳ … 秒後重抓` 不是錯誤。重抓用盡時，訊息是 `快照  發布版連續 8 次都還沒算完`，等 5 分鐘後重跑一次。原句保留。

第 1 步到第 8 步之間，不要填兩欄的值。填了值而公式還沒更新，同步會中止。

**填值**（階段三）：責任編輯依 feature `064` 第四節的規則填值，再以 `Review → 核可選取列` 重新核可那些列。
填了值的列會變成 `Needs review`，直到重新核可。一次填完再同步，不要分批同步。
工程不提供任何一篇的建議值。captain 在同步 PR 的 diff 看每一個值，同意才合併。

**回退**：清空 V、W 的值，指紋回到原值。要刪欄，先刪欄，再 revert 程式。

## 同步

先完成隔離 probe 與正式 SSOT 部署，再設定三個 CSV URL。
正式同步仍要由人明確發起，並在專用分支執行：

```bash
npm run sync-content
git diff -- src/data/history.json src/data/discussions.json
```

> ⚠️ **2026-09-29 補述：上面「先完成隔離 probe 與正式 SSOT 部署，再設定三個 CSV URL」的前提已成立。**
> probe 已完成（feature 044），正式 SSOT 已部署（feature 050），三個 CSV URL 已設在 `.env.local`。
> 2026-09-29 已在 main 實際同步一次：exit 0，40 筆與 16 筆，`src/data/` 無 diff。原句保留。
>
> **已知暫時性失敗**：發布版 CSV 的部分快取會回傳計算中的 `status`，
> 同步印出多行 `實際為「載入中…」` 並中止，不寫入任何檔案。內容本身沒有錯。
> 稍後重跑即可。追蹤票：[`../constitution-features/_archive/070-sync-csv-loading-snapshot.md`](../constitution-features/_archive/070-sync-csv-loading-snapshot.md)。
>
> **2026-09-29 補述（feature 070）：上一段「同步印出多行 `實際為「載入中…」` 並中止」已不成立。**
> 同步現在會自動重抓計算中的版本，最多 8 次，並且只採用算完的版本。
> 重抓用盡時，訊息是 `快照  發布版連續 8 次都還沒算完`，一樣等 5 分鐘後重跑。詳見〈錯誤與復原〉。原句保留。

同步只接受完整的 `Approved` 紀錄。
Node 會重算指紋，並比對 `review_fingerprint`、`approved_fingerprint` 與
`current_fingerprint`。任一狀態、決定、核可者、時間或指紋不符時，兩個 JSON 都不寫。

通過後開 PR。讓編輯台檢查 JSON diff 與預覽網址。不要直接提交到 `main`。

## 錯誤與復原

- `缺少必要欄位`：補齊八個審核欄位，再重新安裝公式。
- `與目前發布內容不符`：確認內容後重新核可。不要手改指紋。
- `approved_at 必須是 ISO 8601 UTC`：用 Review 選單重新核可。
- `無法計算內容指紋`：先修正 `views`、`order` 或 `sticky` 的欄位錯誤。
- Apps Script 顯示審核期間內容變更：重新讀取內容，再重做整批核可。
- `case_ref 與 stance 必須同時填寫或同時空白`：補上另一欄，或清空兩欄。
- `case_ref「…」不在已查證的判決字號清單內`：改用下拉選項。要新增字號，先由工程查證並改 `src/data/verified-case-refs.mjs`。
- `stance「…」不在允許清單內`：改用下拉選項。
- `T1 的簽核欄不齊，缺少 …`（同步）：只建了部分簽核欄，或標題打錯。補齊或修正標題。這一行不讓同步中止。
- `缺少簽核欄位「…」`（Apps Script）：照〈老師簽核欄部署〉第 4 步建欄。
- `老師代稱「…」不在清單內`：確認拼字，或請 captain 更新 `TEACHER_SIGNOFF_LABELS`。
- `第 N 列（id …）的短碼不符`：內容在老師留言後被改過。請老師對新版本短碼再留言一次。

同步失敗時先修正 SSOT。不要手改輸出 JSON 繞過檢查。

**補述（2026-11-25，feature 080）：上面「`T1 的簽核欄不齊…`（同步）…或標題打錯。…這一行不讓同步中止」只對了一半。**
原判斷：標題打錯時，同步印這一行並照常寫出。
新事實：標題打錯時，同步在更早的標題解析就中止，印 `第 N 欄的標題「…」對不到任何預期欄位。檢查是否打錯字。`，走不到這一行。
2026-11-25 以 `buildTrack1` 在記憶體解析 T1 發布版實測：S1 是 `signoff_by3-ˇ（簽核老師）`，回傳 `null`，錯誤 1 筆。
「這一行不讓同步中止」只在「三欄的標題都正確、但只建了一部分」時成立。原句保留。

**補述（2026-11-25，feature 080）：`writeback` 的拒絕代碼。** 任一條成立，該篇不寫入，其他篇照常處理。

- `X1`：沒有 owner 決定、決定不是 approve、`binding: no`，或決定的 briefing 不是目前版本。等 owner 決定，或重新發布。
- `X2`：本機審閱頁或 `result.artifact.rev` 不等於 `review-rev`。審閱頁在發布後被改過。重新產生並 `revise`。
- `X3`：某一節沒有採計的 `approved`。請老師選取該節標題留言 `approved`。「無法定位」的留言交 owner 判斷。
- `X4`：owner 沒有確認簽核者已登入。owner 確認後再回覆同意。
- `X5`：`index.md` 沒有 `sheet-fingerprint`，或與審閱頁的版本短碼不符。重新產生審閱頁並 `revise`。不要手填。
- `X6`：試算表內容在審閱頁產生後被改過。重新產生審閱頁，請老師看新版。
- `X7`：發布版連續 8 次未算完。等 5 分鐘後重跑 `plan`。
- `X8`：標題解析失敗。修正標題（例如 S1 的 `signoff_by3-ˇ`）。
- `X9`：試算表找不到該 `id`（`site_tldr` 為 `order`），或出現兩次。
- `X10`：`signoff_ref` 格式不符或含連結；或簽核者沒有老師代稱。更新 `signers.local.json` 或 `TEACHER_SIGNOFF_LABELS`。
- `X11`：Apps Script 寫入當下指紋不符、寫入期間內容變動，或 `status` 沒有變成 `Approved`。已寫的格全部還原。重新 `plan`。
- `X12`：取不到文件鎖、OAuth 失效、API 錯誤、紀錄分頁缺漏或批次編號重複。不自動重試，先排除原因。
- `X13`：owner 的同意沒有點名這個計畫編號、計畫檔被改過，或重做檢查的結果與計畫不同。重新 `plan`，再請 owner 同意。
- `U1`／`U2`（`undo`）：紀錄分頁沒有這個批次，或該批次已退回過。

**補述（2026-09-29，feature 070 design）**：上面的清單少一種錯誤。它不是內容錯誤。

〈同步〉的「已知暫時性失敗」已記下同一種失敗。本補述補上 `#NAME?` 與分辨方法。
追蹤票已改名為 [`../constitution-features/_archive/070-sync-csv-loading-snapshot.md`](../constitution-features/_archive/070-sync-csv-loading-snapshot.md)；
〈同步〉那則補述的連結仍指向改名前的檔名。

- 訊息：`status 必須是 Approved、Rejected、Needs review 或空白，實際為「載入中…」。`
  或同一句的結尾是 `實際為「#NAME?」。`，通常一次出現很多行。
- 原因：Google 發布的 CSV 有時送出公式還沒算完的版本。試算表本身的內容沒有錯。
  2026-09-29 以唯讀抓取實測，同一網址連抓幾次，有的次數正常，有的次數出現這個值。
- 做法：不要改試算表，不要重新核可。等 5 分鐘後重跑同步。
- 現況：同步**目前不會**自動重抓。feature `070` 已定方向：遇到這種版本時自動重抓，
  用盡時改印「發布版連續 8 次都還沒算完」。**尚未實作。** 合併後本補述會追加一句說明現況。
- 分辨方法：錯誤中有「實際為「載入中…」」或「實際為「#NAME?」」時，先等 5 分鐘重跑一次。
  `site_tldr` 出現 `#NAME?` 時，會連帶出現「order 0 的 status 必須是 Approved」與
  「order ≥ 1 沒有任何一列通過核可」，這兩行是同一個原因。
  重跑後仍有「與目前發布內容不符」時，是內容在核可後被改過，照上面第二項處理。
- **070 已合併，現況見下。** 上面「目前不會自動重抓」「尚未實作」兩句已不成立。原句保留。
  〈同步〉那則補述的連結已於 070 實作時改為新檔名。

**補述（2026-09-29，feature 070 implement）**：同步現在會自動重抓計算中的版本。
重抓只在 `status` 或 `current_fingerprint` 的值完全等於 `載入中…`、`Loading...`、`#NAME?` 時發生。
每個分頁最多抓 8 次，間隔 10、10、20、30、45、60、90 秒，最長約 4.4 分鐘。
被採用的版本仍要通過全部核可檢查。內容欄寫著「載入中…」不會觸發重抓。

- `⏳ Track 2 的發布版還沒算完：… 10 秒後重抓（第 2／8 次）。`：不是錯誤。同步正在等。不用處理。
  之後出現 `✅ Track 2 第 3 次抓到算完的發布版。` 表示已取得算完的版本。
- `快照  發布版連續 8 次都還沒算完`：試算表沒有問題，Google 的發布版還沒算完。
  最後一行是 `…不是內容錯誤。等 5 分鐘後重試。`。等 5 分鐘重跑。
  一直出現時，打開試算表確認 `status` 欄已經算完、選單列有「Review」。
- `快照  重抓期間發布內容改變了`：同步期間有人改了試算表。等編輯完成 5 分鐘後重跑。
- `與目前發布內容不符。需要重新核可。`：訊息不變。內容在核可後被改過，照上面第二項處理。

## 驗證

不接觸 SSOT 的本機驗證：

```bash
node --test tests/approval-content-version-binding.test.mjs tests/track2-case-ref-stance.test.mjs tests/teacher-signoff.test.mjs
npx tsc --noEmit
npm run build
```

兩帳號 probe 仍須在隔離表執行。證據要記錄測試表 ID 雜湊、UTC 時間、兩個角色、
步驟、結果與 Apps Script execution ID。不要記錄 email 或正式 SSOT URL。

**補述（2026-09-04）**：兩帳號 probe 由 feature `044-approval-permission-two-account-probe` 承接，
不在 feature 040 範圍內。probe 尚未執行。

> ⚠️ **2026-09-29 補述：上一句「probe 尚未執行」已不成立。**
> feature 044 已於 2026-09-21 完成兩帳號 probe，`verdict: PASSED`。
> 正式 SSOT 的行為驗收另於 2026-09-29 在正式表上執行（feature 050 的 S7-b 與 S7-d）。原句保留。

**補述（2026-09-29，feature 070 design）**：在暫存目錄執行同步時，exit 0 不代表同步通過。

- 現況：從經過符號連結的路徑執行 `sync-content.mjs`，程式不執行同步，直接 exit 0，沒有任何輸出。
  macOS 的 `mktemp -d` 回傳 `/var/…`，它是 `/private/var/…` 的符號連結，會踩到這個情況。
- 做法：確認輸出含 `🚀 Starting Content Sync...` 與兩行 `✅ 檢查通過`。
  暫存目錄用 `"$(cd "$(mktemp -d)" && pwd -P)"` 取得解開後的路徑。
- feature `070` 已定方向：解開符號連結後再判斷；仍無法判斷時 exit 1。**尚未實作。**
- **070 已合併**：經符號連結路徑執行會正常同步；無法判斷時印 `⛔ 入口判斷失敗` 並 exit 1。
  上一句「尚未實作」與第一項「現況」已不成立。原句保留。
  確認輸出含 `🚀 Starting Content Sync...` 的做法仍然適用。

**補述（2026-11-25，feature 080）**：本機驗證另加 `node --test tests/review-writeback.test.mjs`。
該檔的 Review 留言、決定與連結都是合成資料，只證明程式行為，不是 probe 證據。真實欄位結構由〈Review 核可寫回〉的 V-8 查證。
