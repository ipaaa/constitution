---
id:
title: "h2｜釋字第 272 號：（大標題未填）"
status: review
source: SSOT_收集區 Track 1_history 第 3 列（2026-11-25 讀取）
started: 2026-11-25T22:44:57Z
completed:
verdict:
score:
worktree:
issue:
pr:
sheet: Track 1_history
sheet-fingerprint: ac69b8e7076d2650ef19d76c53951f6a8e7bc78a9ec600e474869f504013bbbd
review-briefing: briefing:be388518e2184105beaa92ddb3d76830
review-version: 2
review-rev: sha256:fab342f438198e70de147d4e8c48cebdbbee8933c907dec9c74c4c33b74b3183
review-expiry: 2026-12-08T22:05:40.461Z
owner-decision:
owner-decided-at:
---

試算表 `Track 1_history` 列 `h2`（訴訟權，1991；試算表狀態 `Needs review`）。審閱頁：`h2/h2.md`。分享連結見 `links.local.json`（不進 git）。

## Acceptance criteria

**AC-1 — owner 已核可目前版本的審閱頁。**
Verified by: `subspace-relay-client decision <review-url> --briefing briefing:c4207eb6a64e6ea48ab845f48bffb428` 回傳 `decision: approve`，且 `result.artifact.rev` 等於 `review-rev`。審閱頁內容改動即令 rev 不符而失敗。

**AC-2 — 每一節都有已登入帳號的 `approved`。**
Verified by: `subspace-relay-client feedback <review-url>` 中，每個 `##` 節標題都有至少一則已登入帳號留下的 `approved` 留言。沒登入的留言不算。少一節即失敗。

## Review record

### 版本 1（briefing:c4207eb6a64e6ea48ab845f48bffb428）

- 2026-11-25T22:44:57Z — 發布審閱頁 `h2/h2.md`（內容直接讀自試算表）。等待專家留言與 owner 決定。

### 各節專家簽核（版本 1）

| 節 | 簽核 |
|---|---|
| 左半邊｜憲法原則 | — |
| 右半邊｜大法官解釋 | — |

### 版本 2（briefing:be388518e2184105beaa92ddb3d76830）

- 2026-12-01T22:05:50Z — 依 captain 指示（2026-12-01）以 feature 080 新版 render 重新產生並 `revise` 同一連結：延長期限至 2026-12-08T22:05:40.461Z，並寫入 `sheet-fingerprint`。內容各節不變；讀取日期更新。

### 各節專家簽核（版本 2）

| 節 | 簽核 |
|---|---|
| 左半邊｜憲法原則 | — |
| 右半邊｜大法官解釋 | — |
