---
session-date: 2026-11-25
sequence: 1
first-commit: 909b234
last-commit: 9c578cc
duration: ~4h30m（commit 時間；整段工作自 2026-11-20 起）
---

# Session Debrief — 2026-11-25 #1

本 session 把審稿流程從試算表選單改到 Spacedock Review：新建 `docs/content-review/` workflow，T1 42 則與 T2 17 則都有審閱頁並已上線給老師；開 feature 080（Review 核可寫回試算表），走完 design、implement、verify，停在 verify gate 等 captain。

## Shipped

- 無 constitution-features 票在本 session 合併上線。
- 非票的 PR：[#51](https://github.com/ipaaa/constitution/pull/51)（content-review workflow 首版）＋ [#52](https://github.com/ipaaa/constitution/pull/52)（改為直接讀試算表、新增 T2、AI 初擬標註）。

## Filed (backlog)

- **080** `080-review-signoff-writeback` — 老師在 Review 簽核、owner 在 Review 核可後，把核可寫回試算表 SSOT_收集區，取代試算表審核選單。

## Non-PR commits (workflow-only)

票況轉換與封存：

- `e4cd61d` 封存 078 `078-t1-teacher-rereview-plan`（verdict rejected）— 由 content-review 審稿流程取代。
- `a9ef905`、`ad4d89e` 080 design 報告與 P-0 前提。
- `09dad9a`、`4b9c657` 080 implement／verify 報告鏡像回 main（frontmatter 保留）。

其餘為 `dispatch:`／`state:` 例行轉換。

## Decisions

- 審稿改用 Spacedock Review；試算表審核選單將停用（080 D-2：第一批寫回成功後才拿掉）。
- 簽核只算**已登入帳號**的 `approved` 留言；審閱者可能是老師委派的博士生，不設固定名單，由 owner 把關。
- 修改一律回試算表。只有改過的節要重審；試算表新文字與老師建議逐字相同時，由 owner 決定是否直接採計。
- 審閱頁直接讀試算表（唯讀），所以未核可的 h2、h28、d3 也送審。T1 四欄與 T2 貓頭鷹短評標 `AI 初擬`（預設皆未經真人改寫）。
- 分享連結不進 git（repo 公開）：存本機 `docs/content-review/links.local.json`；`INDEX.md`、`INDEX-T2.md` 亦不進 git。
- 全部審閱頁重新發布為新連結 v1，舊連結全數作廢；h34、h35 為 v2（標出大標題重複，feature 062）。
- 080：D-0～D-3 全照建議（Apps Script API 寫入；第一期 owner 點名計畫編號才寫；079 不照現狀合併）。
- 062 交老師在 Review 處理；077 擱置；079 不合併、待退回拿掉同步轉交檢查。
- 051、053、072 captain 核可，已 arm 合併，PR 尚未建立；069 PR 草稿已備，暫緩推送（優先順序：審閱頁）。

## Issues — Workflow

- **試算表 T1 S1 標題打錯：** `signoff_by3-ˇ（簽核老師）`。網站同步 T1 會整份中止，附簽核選單也不能用。captain 手動改成 `signoff_by（簽核老師）`（080 P-0）。尚未修。
- **PR #52 讓既有守衛測試失敗**（審閱頁程式同時含寫檔與網站資料檔名）。誤報，080 以 `site-data.mjs` 修正（`8d2c391`）。FO 開 PR 前未跑全套測試。
- **Review 每日發布上限：** 重新發布 59 頁時中途遇到 429（daily briefing quota），約 72 分鐘後恢復。h41 的中斷上傳實際已成功，已採用該連結。
- **Review CLI 讀不到「已登入」標記：** 第一期改由 owner 在網頁確認（080 P-1 待第一則真實留言查證）。
- **連結 7 天到期：** 延長只能 revise（版本 +1）。

## Issues — Spacedock

- `spacedock merge guard <slug> --verdict passed` 對 069 拒絕（「merge hook 尚未執行」），卻在工作區留下未提交的 `status: complete`／`verdict: PASSED`。兩次皆以 `git checkout` 還原。已以 `/feedback` 草稿記錄，未提 GitHub issue。
- 已提至 spacedock-review：[#2](https://github.com/spacedock-dev/spacedock-review/issues/2)（agent 背景配對無法完成；中斷後 `pair` 一律 invalid_request）、[#3](https://github.com/spacedock-dev/spacedock-review/issues/3)（分享者自選或延長連結效期）。

## Observations

_(none recorded)_

## Agent Testimonial

- Date: 2026-11-25
- Harness/runtime: Claude Code
- Model: Claude Opus 5.5
- Model version/build: claude-opus-5-5
- Session scale: 10 tasks touched（051、053、062、069、072、077、078、079、080 與 content-review workflow）；4 workers dispatched；2 PRs merged（#51、#52），1 PR draft（069）

Spacedock 的價值在可追溯：080 每一階段有報告、有 gate，worker 先查證最大風險（Review 分不出登入），才沒有把設計建在錯的前提上。摩擦也明顯：worktree 票的報告要手動鏡像回 main 才能改 status；`merge guard` 失敗卻留下半寫入；status 排程不顯示剛建立的 design 票（被同階段的舊票佔住），我只能依 captain 指示手動 stamp dispatch。content-review 這條線大量直接在主工作區動手，比走 worker 快，但也因此漏跑測試（PR #52）。跨 compaction 的接續靠摘要，需要重讀契約，成本不低。

## What's Next

**重開機後會失去：**
- 080 的 implement 與 verify worker（verify gate 狀態已寫在檔案，不會遺失）。
- 12/1 上午 10:07 的延長連結提醒（只存在本 session；captain 已自行加到行事曆）。

**等 captain：**
- 080 verify gate：核可進入 review？接受 F-1 行數超出？（gate 已 prepare：`briefing:080:verify:attempt-1:revision-1`）
- 修正 T1 S1 標題（P-0）。
- 用非 owner 帳號在任一則審閱頁留一則登入留言（P-1）。
- 第一位老師留言後，提供 Review 顯示名稱 → 老師代號，填入 `docs/content-review/signers.local.json`。

**審稿進行中：**
- T1 索引與 T2 索引連結記在 `links.local.json`（`_index`、`_index_t2`），12/3 到期；12/1 前收留言、記簽核、只延長未審完的篇。

**暫緩：** 069 PR（草稿在 scratchpad，重開機後重建即可）；051、053、072 合併 PR（建議順序 069 → 051 → 053 → 072，TODO.md P3-8 同點衝突以聯集解）；079 退回修改；077 擱置；`docs/constitution-features` 另有 5 個 orphan worktree（051、053、069、072、079）。
