# 憲庭加好友 — 內容產線待辦清單

體檢日期：2026-08-31　　最後更新：2026-09-03

**最後查核**：2026-09-04（feature 041 逐處查證敘述與實際行為是否相符）

本清單依**危險程度**排序，不是依工作量。每一項都附證據與驗證指令，可自行重跑確認。

**產線設計已定案**，見 [`../content-pipeline/design.md`](../content-pipeline/design.md)。P2、P3 的多數項目已被該設計吸收為施工項目。

---

## 📁 這件事的文件放在哪

| 想知道什麼 | 看哪一份 |
|---|---|
| **出了什麼事、為什麼會上線** | [`2026-08-31-content-pipeline.md`](./2026-08-31-content-pipeline.md)　←　**先看這份**。「三個破洞 → 四道防線」的因果總表在文件上方的「第二次補述」 |
| **還有什麼要做、誰做** | 本檔案 |
| **產線的一切**（目標、現況、進度、規格、施工順序） | [`../content-pipeline/design.md`](../content-pipeline/design.md) ← 產線只有這一份 |
| **被搶救出來的內容** | [`../content-rescue/`](../content-rescue/) —— 回填清單、短評網站版備份 |

> ⚠️ 體檢報告的「三、根因」寫於 2026-08-31，**不完整** —— 它解釋了資料為什麼會壞，但沒解釋為什麼會上線。缺的那塊（每次部署都自動重跑同步）在同一份文件的第二次補述裡。

---

## ⛔ 動工前必讀

```
不要執行：
  node scripts/sync-content.mjs
  npm run sync-content
  npm run build          ← build 也會跑 sync
```

> ⚠️ **2026-09-04 更正：`npm run build` 的禁令已於 2026-09-02 解除。**
> 上面方框與下面三段寫於 2026-09-01，當時同步程式還沒改寫。
> `package.json` 的 `build` 現在是 `next build`，不含同步。改動在 PR #32。
> 驗證方式：`npm run build` 前後跑 `shasum -a 256 src/data/*.json`，兩次相同。
> 2026-09-04 於 feature 041 的 worktree 實測，兩檔指紋前後皆未變。
> 下面「真正的解除條件」所指的施工項目 7 與 8，都已於 2026-09-02 完成。
> 仍然不要自己執行 `npm run sync-content` 或 `node scripts/sync-content.mjs`。
> 那兩個指令會覆寫 `src/data/*.json`。只在要發布內容時執行，且跑完必須開 PR 對 diff。
> 原文保留。本次更正見文末「進度紀錄」的 2026-09-04 一列。

**這條禁令尚未解除。** 2026-09-01 更新：搶救內容已回填試算表（原本的解除條件），
但**同步程式還沒改寫**，所以現在跑它仍會出問題：

- 它不認識 `site_tldr` 分頁 → 網站的摘要區塊會消失
- Track 1 的把關仍是壞的 → `status` 空白也放行
- 檢查機制還沒有 → 有問題只印警告，繼續寫入

**真正的解除條件**：完成 [`../content-pipeline/design.md`](../content-pipeline/design.md)
第五節的施工項目 7 與 8。

要驗證改動，用 `npx tsc --noEmit` 與 `npm run dev`（`dev` 不含同步）。

**目前的保護狀態**：Vercel 的 `TRACK_1_CSV_URL` / `TRACK_2_CSV_URL` 已改名加 `_disabled`（2026-08-31），sync 會自動跳過。已實測驗證：

```
⚠️ TRACK_1_CSV_URL not set. Skipping Track 1 sync.
退出碼 0（部署不會因此失敗）
檔案指紋執行前後相同（檔案未被更動）
npm run build 完整跑過，16 個頁面全部產生成功
```

代價是**產線目前處於刻意斷開狀態** —— 試算表的任何更新都不會反映到網站。這是安全的停機，但不應長期維持。

`npm run dev` 不含 sync，可安全用於檢視目前會發布的內容（`http://localhost:3000/past`）。

---

## 產線現況

產線的目標、現況、進度、施工順序**全部集中在一份文件**：
[`../content-pipeline/design.md`](../content-pipeline/design.md)

本清單只列產線以外、或卡在人的項目。產線本身的施工進度不在這裡重複記錄。

## 🔔 現在的下一件事

### ~~1. `git push origin main`~~ ✅ 已完成（2026-09-01）

`5cdb0d4..5e6048d`，10 個 commit 已推送並部署。**線上實測驗證通過**（自 605KB bundle 直接比對，非僅看部署狀態）：

| 應該消失 | 結果 | 應該出現 | 結果 |
|---|:---:|---|:---:|
| h15 錯位的整段條文 | ✅ | d7 真實摘要 | ✅ |
| tldr 的 `test test test` | ✅ | d8 真實摘要 | ✅ |
| 佔位摘要 | ✅ | tldr 三重點 | ✅ |
| | | d7 owl 短評 | ✅ |
| | | noindex | ✅ |

驗證指令：
```bash
curl -s https://constitution-nine.vercel.app/past -o p.html
# 內容為 client-render，資料在 JS bundle 而非 HTML，需抓 /_next/static/*.js 比對
```

> 📌 **2026-09-21 補充：要拿「渲染後的真 HTML」時的安全作法。**
>
> 為什麼 `curl` 只拿得到外框：`src/components/LaunchGate.tsx` 的
> `if (!ready) return null;` 中，`ready` 只在 `useEffect` 裡設為 true，
> 而 `useEffect` 不在伺服器端執行。所以任何被 `LaunchGate` 包住的頁面，
> 伺服器端渲染出來都是 `null`，`curl` 只會拿到導覽列與頁尾。
>
> **正確作法：把已 commit 的狀態複製到暫存目錄，只在副本裡改那一行。**
> 候選檔（工作目錄裡真正要交付的檔案）一個位元都不動。
>
> ```bash
> git archive HEAD | tar -x -C "$SCRATCH/repo"
> cp -Rc <repo-root>/node_modules "$SCRATCH/repo/node_modules"   # -Rc 走 APFS clone，不佔空間
> # 只在副本裡把 LaunchGate.tsx 那一行改成：
> #   if (!ready && typeof window !== 'undefined') return null;
> cd "$SCRATCH/repo" && ./node_modules/.bin/next dev -p <port>
> curl -s "http://localhost:<port>/future" -o real.html
> ```
>
> **限制：`git archive HEAD` 取的是「已 commit」的狀態。**
> verify 階段正確（候選已 commit）。implement 階段邊改邊驗時它看不到未 commit 的修改，
> 要改用 `git stash create` 產生暫時 commit 再 archive，或用
> `rsync -a --exclude node_modules --exclude .next <repo-root>/ "$SCRATCH/repo/"`。
>
> ⛔ **不要用「暫時改候選檔、抓完再還原」的作法。**
> 它的安全性取決於「改」與「還原」之間不被打斷。本專案常有多個 agent 同時作業，
> 一旦那個狀態被 commit 出去，尚未發布的站台就會在**伺服器端**吐出完整內容，
> 而 `noindex` 只擋遵守規則的爬蟲。

### ~~2. 回填 SSOT 的 10 格~~ 🟡 **大部分已完成（2026-09-01 查核）**

→ [`../content-rescue/ssot-backfill.md`](../content-rescue/ssot-backfill.md)

直接讀 `SSOT_收集區` 查核，非依回報：

- ✅ **6 格已完成**：d7/d8/d9 的 abstract 與 owl comment，與清單逐字相符
- ✅ d7 vibe 已更新為 `📣 懶人入門`
- ✅ **d8/d9 vibe 已確認**：三支 Reels **刻意統一**為 `📣 懶人入門`（2026-09-01 captain 裁示）。回填清單原訂的 `💬 正反交鋒` / `🔥 公民必讀` 作廢
- 🔄 tldr 那格**已被結構變更取代** —— 見下方 P1-5

**回填工作到此結束，SSOT 內容面已無待辦。**

### 3. ~~P1-5　`site_tldr` 通不到網站~~ ✅ **已納入設計（2026-09-01）**

你把 tldr 從 `Track 2_discussion` 移出、改放進 `site_tldr` 分頁並改成一列一重點 —— **這個判斷是對的**，它修掉了 design.md 原本的一個矛盾：

- 原設計把 tldr 當 Track 2 的一列（第四節驗證範例即以它為例）
- 但原設計要求 Track 2 的 `year`／`vibe` 必填，而 tldr 兩者皆空
- 加上「驗證失敗即中止、全有全無」→ **照原設計施工完，第一次跑 sync 就會被自己擋下來**

**已於 [design.md](../content-pipeline/design.md) 補齊**：分頁定義、欄位規則、sync 還原方式、驗證規則、施工項目 4／6b／7。詳見該文件文末修訂紀錄。

仍須留意的兩個靜默失敗點（已寫入設計，施工時對照）：

- `id: 'tldr'` 不可更動 —— `OfficialTLDR` 的 `if (!item) return null`（`src/app/present/page.tsx:75`）會讓取不到時整塊消失，不報錯、不擋 build
- ~~`order 0` 那列的 `status` 空白~~ ✅ **已補為 `Approved`**（2026-09-01，由發布的 CSV 實測確認，非依回報）

**附帶問題已解決**：`site_tldr` 曾有兩個同名 `status` 欄，2026-09-01 已由人工移除，僅留一欄。現行欄位為 `order | label | text | status | link`（已直接讀 SSOT 確認）。該情境已寫成 design.md 的共通驗證規則。

現在的狀態：

```
① SSOT   ✅ ──✂── ② repo ✅ ──✅── ③ 線上 ✅
         ↑
   內容與結構都就緒，剩「把線接回去」的工程施工
```

---

## 受眾與緊急度（2026-08-31 修正）

原清單假設網站對外公開，事後確認**實際受眾為工作夥伴，有連結才看得到**，其中包含法學背景者。

因此 P0 的定義調整為：**上線前必須清乾淨**，而非「正在傷害讀者」。唯一例外是 `h2` 的法律錯誤 —— 理由改變但優先級維持，見 P0-2。

相關的公開範圍事實（詳見體檢報告的修正補述）：

- `LaunchGate` 只有「全開」與「僅開三頁」兩種狀態，無法做到夥伴看全部、公眾看部分
- 它是 client-side 遮蔽，不是存取控制；頁面內容仍完整送達瀏覽器
- 已加入 `robots: { index: false, follow: false }`（2026-08-31），並驗證產生的 HTML 確實輸出該標籤。**發布前必須移除，見 P3-8**

---

## P0 — 上線前必須清乾淨

### ~~P0-1　Track 1 有 15 筆欄位錯位（25 筆中的 60%）~~ ✅ 已完成

- **狀態**：**已修復**（2026-08-31，commit `8d3f8f9`）
- **驗證結果**：`0/25 筆壞掉: []`
- **資料來源**：採 `SSOT_收集區`（透過 xlsx 匯出取得完整 42 列，非取樣）。選此來源而非從 json 反推，因為貼上後 `收集區` 仍持續被編輯 —— 例如 h24 的「遺屬**前**金」錯字已被改正、h23/h24 敘述已重寫得更精確。反推只能還原貼上當時的版本，會蓋掉這些成果
- **附帶處理**：`textbook.chapter` 設為空字串（`收集區` 無此欄），並修改 `past/page.tsx` 使空值不渲染標題（commit `f4ae418`，`tsc --noEmit` 通過）
- **仍成立的風險**：此修復存在於 repo。若日後 sync 來源仍為 `SSOT_Editor`，會被重新破壞。解除條件為完成 [design.md](../content-pipeline/design.md) 的施工項目 7、8

<details>
<summary>原始問題記錄</summary>

- **影響**：`h15`–`h29` 全部欄位錯位，年份欄顯示整段憲法條文，`ruling_id` 全空
- **規律**：`h14` 以前正常，`h15` 以後全錯 → 一次性批次貼上事故，非零星手誤
- **錯位方式**：

| 收集區欄位 | 跑到 Editor 的 |
|---|---|
| `year` | `chapter` |
| `ruling_id` | `content` |
| `ruling` | `handwriting` |
| `content` | `year` |
| — | `ruling_id` 變空白 |

- **受影響的列**：

| id | 主題 | 正確年份・判解 |
|---|---|---|
| h15 | 集會自由 | 1998・釋字445 |
| h16 | 言論自由 | 2022・111憲判2 |
| h17 | 轉型正義 | 2020・釋字793 |
| h18 | 隱私權 | 2005・釋字603 |
| h19 | 權力分立 | 2024・113憲判9 |
| h20 | 性別平等 | 2021・釋字807 |
| h21 | 性別平等 | 2024・113憲判6 |
| h22 | 性別平等 | 2023・112憲判1 |
| h23 | 社會權(勞保) | 2006・釋字609 |
| h24 | 社會權(遺屬年金) | 2018・釋字766 |
| h25 | 政治旋渦中的大法官 | 2007・釋字632 |
| h26 | 基本權利保障 | 2020・釋字791 |
| h27 | 原住民族權利 | 2021・釋字803 |
| h28 | 原住民族權利 | 2022・111憲判4 |
| h29 | 基本權利保障 | 2001・釋字535 |

- **誰能做**：工程師（修 `history.json`）＋ 需 `收集區` 的正確值
- **驗證**：
  ```bash
  python3 -c "
  import json,re
  h=json.load(open('src/data/history.json'))
  bad=[r['id'] for r in h if not re.fullmatch(r'\d{4}',str(r['reality']['year']).strip())
       or not str(r['reality']['ruling_id']).strip()]
  print(len(bad),'筆壞掉:',bad)"
  ```
  修好後應輸出 `0 筆壞掉: []`

</details>

---

### P0-2　h2 的釋字第272號內容錯誤（法律錯誤）　🔺 全清單最高優先

> **2026-09-21 補述：此列在線上已消失，並加一道反向保護。原文保留。**
> feature `056`（`../constitution-features/_archive/056-pre-launch-checklist.md`）的複驗確認：captain 清空 `status` 後，
> `scripts/sync-content.mjs:354` 的 `isApproved()` 把 `h2` 濾掉。`src/data/history.json` 40 筆內已無 `h2`。
> 讀者現在看不到這筆錯誤。
> 「待法學確認」仍然成立。改變的只是它不再是線上可見的錯誤，而是一道必須守住的閘門。
> **反向保護見本節末的「反向保護」一條。**

- **狀態**：**待法學確認** — 不要在確認前修改
- **為何在受眾修正後仍維持最高優先**：看到這筆錯誤的人**包含法學背景的工作夥伴**。專業受眾看到錯誤的釋字解讀，對專案專業性的信任損害，比公開與否更難補救。這是唯一不因「還沒公開」而降級的項目
- **影響**：現行資料將釋字第272號誤植為言論自由案
- **證據**：

| | 線上（history.json） | 收集區（已被改正） |
|---|---|---|
| category | 言論自由 | **訴訟權** |
| ruling | 廢除刑法100條運動・保障和平表達政治異議的自由 | 限制戒嚴時已確定之軍事審判案件只能透過再審或非常上訴途徑救濟，並不違憲 |
| content | 憲法第十一條…言論、講學、著作及出版之自由 | 戒嚴期間非現役軍人受軍事審判，屬憲法容許之例外… |

- **判斷**：釋字第272號為軍事審判案，非言論自由案。`收集區` 版本應為正確版
- **注意**：此列結構正常，機器掃不出來，只有靠人讀才發現
- **誰能做**：法學協作者確認 → 工程師修正
- **卡在**：需要一位法學背景的人拍板
- **反向保護**（2026-09-21 加入，對應 `056` 的 `G-6`）：把 `h2` 重新標成 `Approved` 之前，必須先有法學背景者的確認記錄。
  沒有記錄就重新標 `Approved`，下次同步會把錯誤內容送回線上。
  **查驗指令以 `../constitution-features/_archive/056-pre-launch-checklist.md` 第三節標記 `# canonical: G-6` 的那一段為正本，本檔不另存副本**
  （2026-09-24 cycle 8 改；原本此處自帶一份 `node -e` 指令，見下方補述）。通過條件為印出 `G-6 PASS` 且離開碼 `0`。
  2026-09-21 曾實測 id 層輸出 `false false`。任一列回來、或 `272` 的內容以任何 id 出現，表示有人把該列重新標成 `Approved`，
  `../constitution-features/_archive/056-pre-launch-checklist.md` 的 gate 即不通過，不可移除 noindex（見 P3-8）

> **2026-09-24（cycle 8）補述：本節原本自帶一份 G-6 查驗指令，已移除並改為指向正本。原指令逐字保留於此。**
> 原句為：「沒有記錄就重新標 `Approved`，下次同步會把錯誤內容送回線上。查驗指令如下，兩個輸出都必須是 `false`：」，其後為一個 `bash` 區塊，內容逐字為 `node -e "const a=require('./src/data/history.json');const i=a.map(x=>x.id);console.log(i.includes('h2'),i.includes('h28'))"`。
> **為什麼移除而不是留著**：`056` 的 G-6 判準已於 2026-09-24（cycle 8）補上內容層斷言（`JSON.stringify(a).includes('272')`），
> 因為只看 id 會漏掉「同樣的錯誤內容換一個 id 重新核可」。本檔這一份是 id 層的舊形式，留著就是第二份會分岔的副本——
> 事實上它在被移除時**已經**與正本不同形（`console.log` 對 `process.exit(1)`）。
> `056` 的分岔偵測只掃該票一個檔案，看不到本檔，所以本檔的副本沒有任何機制保護。移除副本比再蓋一層偵測可靠。
> **2026-09-24（cycle 9）補述：上面提到的內容層斷言已再次改強，該描述只反映 cycle 8 當時的判準。原句不改寫。**
> `056` 的 G-6 內容層已於 2026-09-24（cycle 9）從裸子字串 `JSON.stringify(a).includes('272')` 改為 **case-number 型樣**——
> 容忍半形／全形數字、有無空格（半形或全形）與簡繁，並掃**所有字串欄位**、回報命中的欄位路徑。
> 原因是裸子字串**兩個方向都錯**：漏掉全形 `釋字第２７２號`（fail-open，靜默），又會打到圖片網址裡的 `272`（fail-closed）。
> **現行寫法一律以正本為準**，即 `../constitution-features/_archive/056-pre-launch-checklist.md` 標記 `# canonical: G-6` 的那一段；本檔仍不另存副本。

---

### ~~P0-3　`tldr` 的測試字串~~ ✅ 已完成

- **狀態**：**已真修復**（commit `fe04178`）。先於 `d397059` 暫時移除止血，後自 commit `75df766` 還原 2026-04-16 寫好的真實三重點，整筆加回
- **關鍵發現**：該內容並非缺失，而是曾經寫好後被 sync 覆蓋

<details>
<summary>原始問題記錄</summary>

- **狀態**：未處理
- **內容**：

  ```
  **權限界線**：test test test test
  ** 權力分立**：test etst test
  ** 測試測試**：ttsss tttsss tts
  ```

- **為什麼會上線**：該列 `status` 標為 `Approved`，通過了 sync 的過濾
- **誰能做**：編輯台（改試算表）或工程師（改 json）
- **驗證**：
  ```bash
  grep -c "test test test" src/data/discussions.json   # 應為 0
  ```

</details>

---

### ~~P0-4　6 筆佔位摘要~~ ✅ 已完成

- **狀態**：**全部修復**
  - `d2` `d4` `d6` —— 自 `SSOT_收集區` 取真實摘要（commit `8890d8d`）。與未來 sync 結果一致，未製造新分歧
  - `d7` `d8` `d9` —— 自 commit `75df766` 還原 2026-04-16 寫好的摘要（commit `fe04178`）
- **驗證**：`test字串: 無　佔位摘要: 無`
- **待回填 SSOT**：`d7/d8/d9` 三則摘要從未進入試算表，見 P1-1

---

### ~~P0-5　`d1` 的反方意見掛著虛構出處~~ ✅ 已刪除（2026-09-01）

- **狀態**：**已移除**。從 `discussions.json` 的 `d1` 刪掉整個 `opposing_views` 欄位（37 行），剛好對應當初加進來的行數
- **為什麼刪資料就夠**：渲染那行是 `{item.opposing_views && item.opposing_views.length > 0 && (...)}`，沒資料就不渲染，「立場觀點」整個區塊自動消失。元件與型別保留未動，因為 `019` 那張票還開著
- **驗證**：假出處出現次數 `0`；資料仍為 16 筆；`npx tsc --noEmit` 通過

<details>
<summary>原始問題記錄（含來歷追查）</summary>

- **線上位置**：`https://constitution-nine.vercel.app/present/d1` 的「**立場觀點**」區塊，兩張卡片的出處行
- **程式位置**：`src/components/opposing-views/OpposingViewCard.tsx` L17–23，把 `author`／`affiliation`／`year` 以「，」串成一行直接顯示
- **資料位置**：`src/data/discussions.json` → `d1` → `opposing_views`（**全站只有這一筆有**）
- **內容**：

| | 立場 | 掛的出處 |
|---|---|---|
| 觀點 1 | 認為法庭應尊重國會多數決 | `某學者，某大學法律系，2025` |
| 觀點 2 | 認為大法官自行解除門檻缺乏程序正當性 | `某法官，司法院，2026` |

- **為何列 P0，而非 P1-3 的附帶問題**：論述本身是**真的** —— `summary`／`fullArgument`／`editorialNote` 都有實質內容，`editorialSources` 還引了張嘉尹與蘇彥圖的真實連結。**只有掛名是虛構的。** 對法學背景的工作夥伴而言，這不會被讀成「還沒填」，而是「把一段論述掛在一個不存在的學者名下」。這與 `h2` 同一類：傷的是專業信任，且更難解釋
- **誰加的**：commit `58c433e`（2026-04-30 09:30），git 作者是 `ipa <ipawei@gmail.com>`、`Co-Authored-By: Claude Opus 4.6` —— **是 agent 在你的 session 裡寫的，掛在你的 git 身分下**
- **內容從哪來**：`015` 的 entity 文件裡有一節標題就叫 **「Sample data shape in `discussions.json`」**，那段示範 JSON 用 `某學者` 當佔位值來說明資料結構。**實作時把那段結構示範直接當成真實內容寫進了 `discussions.json`。**
- **原本規劃的流程沒有執行**：同一份文件的「Data source & workflow」寫明 ①允中(邵允鍾)整理材料 → ②編輯台(蘇慧婕等)審查中立性 → ③才寫入 `discussions.json`。三步都沒發生
- **通過了 gate**：`015` 的 verdict 是 `PASSED`、score 0.7。示範資料被當成內容這件事，當時沒有被指出
- **誰能做**：編輯台決定 → 工程執行
- **選項**：
  1. **拿掉假掛名，改標為「編輯部整理」**（建議）—— 這兩段本來就是編輯部的整理，照實說即可，不必找人掛名
  2. **補上真實出處** —— 觀點 2 就是三位大法官不同意書的立場，可正當引用；觀點 1 的「反多數決困境」是通說，但需指定願意掛的那份文獻
  3. **這一筆先不顯示**，等允中的材料到位再上
- **驗證**：
  ```bash
  grep -c "某學者\|某法官\|某大學法律系" src/data/discussions.json   # 應為 0
  ```
- **關聯**：此項與「反方意見要不要進 SSOT」是兩件事，見 P1-3

</details>

---

### P0-6　`h28` 掛了 `h14` 的標題　🔺 對外可見的事實錯誤

> **2026-09-21 補述：此列在線上已消失，並加一道反向保護。原文保留。**
> feature `056`（`../constitution-features/_archive/056-pre-launch-checklist.md`）的複驗確認：`src/data/history.json` 40 筆內已無 `h28`。
> 標題「對外可見」這個描述已不成立。「待補正確標題」仍然成立。
> **反向保護見本節末的「反向保護」一條。它補在下方「解除方式」之上，不取代它。**
> 同一次複驗另外找到一組同型缺陷：`h34`（釋字第708號）與 `h35`（釋字第710號）的 `reality.title` 一字不差，
> 兩筆都在線上。該項由 `056` 列為 D4 並另行開票，不併入本節。

- **狀態**：已由 captain 於 2026-09-02 清空 `status` 暫時擋住，**待補正確標題**
- **證據**：兩筆的 `title` 一字不差

| id | 判解 | title |
|---|---|---|
| `h14` | 111年憲判字第17號 | 遲來的正義，西拉雅族正式找回原住民身分。 |
| `h28` | 111年憲判字第 4 號 | 遲來的正義，西拉雅族正式找回原住民身分。 |

- **`h28` 實際在講什麼**：原住民身分的取得方式（從父姓、母姓或傳統名字認定），不是西拉雅族正名
- **為什麼先前抓不到**：037 做過兩次「505 項欄位比對」，但那驗的是「有沒有忠實抄自試算表」。
  **這裡是試算表本身寫錯**，逐欄比對必然通過
- **誰能做**：內容判斷。FO 不擬標題 —— 生一句「看起來對」的正是本專案在清的東西
- **反向保護**（2026-09-21 加入，對應 `056` 的 `G-6`）：把 `h28` 重新標成 `Approved` 之前，必須先有確認記錄，
  記明正確 `title` 已經由具法學背景者核對過。FO 不擬標題。
  **查驗指令與 P0-2 的「反向保護」同一條，正本在 `../constitution-features/_archive/056-pre-launch-checklist.md` 的 `# canonical: G-6`，本檔不另存副本**
  （2026-09-24 cycle 8 改；原本此處自帶一份 `node -e` 指令，見下方補述）。通過條件為印出 `G-6 PASS` 且離開碼 `0`。
  2026-09-21 曾實測 id 層輸出 `false false`。任一列回來，表示有人把該列重新標成 `Approved`，
  `../constitution-features/_archive/056-pre-launch-checklist.md` 的 gate 即不通過，不可移除 noindex（見 P3-8）
- **解除方式**：在 `SSOT_收集區` 補上正確 `title`，並把 `status` 改回 `Approved`。此步驟以上一條的確認記錄為前置

> **2026-09-24（cycle 8）補述：本節原本自帶一份 G-6 查驗指令，已移除並改為指向正本。原指令逐字保留於此。**
> 原句為：「記明正確 `title` 已經由具法學背景者核對過。FO 不擬標題。查驗指令與 P0-2 的「反向保護」同一條，兩個輸出都必須是 `false`：」，其後為一個 `bash` 區塊，內容逐字為 `node -e "const a=require('./src/data/history.json');const i=a.map(x=>x.id);console.log(i.includes('h2'),i.includes('h28'))"`。
> **為什麼移除而不是留著**：`056` 的 G-6 判準已於 2026-09-24（cycle 8）補上內容層斷言（`JSON.stringify(a).includes('272')`），
> 因為只看 id 會漏掉「同樣的錯誤內容換一個 id 重新核可」。本檔這一份是 id 層的舊形式，留著就是第二份會分岔的副本——
> 事實上它在被移除時**已經**與正本不同形（`console.log` 對 `process.exit(1)`）。
> `056` 的分岔偵測只掃該票一個檔案，看不到本檔，所以本檔的副本沒有任何機制保護。移除副本比再蓋一層偵測可靠。
> **2026-09-24（cycle 9）補述：上面提到的內容層斷言已再次改強，該描述只反映 cycle 8 當時的判準。原句不改寫。**
> `056` 的 G-6 內容層已於 2026-09-24（cycle 9）從裸子字串 `JSON.stringify(a).includes('272')` 改為 **case-number 型樣**——
> 容忍半形／全形數字、有無空格（半形或全形）與簡繁，並掃**所有字串欄位**、回報命中的欄位路徑。
> 原因是裸子字串**兩個方向都錯**：漏掉全形 `釋字第２７２號`（fail-open，靜默），又會打到圖片網址裡的 `272`（fail-closed）。
> **現行寫法一律以正本為準**，即 `../constitution-features/_archive/056-pre-launch-checklist.md` 標記 `# canonical: G-6` 的那一段；本檔仍不另存副本。
- **驗證**：
  ```bash
  # 同步後，兩筆的 title 不應相同
  python3 -c "
  import json; h=json.load(open('src/data/history.json'))
  t={r['id']:r['reality']['title'] for r in h if r['id'] in ('h14','h28')}
  print(t); print('相同' if len(set(t.values()))==1 else '已區分 ✅')"
  ```

### P0-7　判決門檻的具體人數待法學確認（法律判斷）　🔺 與 P0-2 同級

- **狀態**：**待法學確認** — 程式碼已停止顯示任何人數，確認前不要填回數字
- **背景**：站上原本寫「判決門檻 10 名大法官同意」。這句錯兩層：
  10 是「參與評議人數下限」，不是同意人數；而訂下它的條文已經失效
- **一手來源**：

| 項目 | 內容 | 出處 |
|---|---|---|
| 現行有效門檻 | 「應經大法官現有總額三分之二以上參與評議，大法官現有總額過半數同意」 | 憲法訴訟法第 30 條第 1 項 |
| 已失效的固定下限 | 參與評議不得低於 10 人；同意違憲宣告不得低於 9 人 | 同法第 30 條第 2 項 |
| 失效依據 | 114 年憲判字第 1 號，114-12-19（2025-12-19）公告日起失其效力 | https://cons.judicial.gov.tw/docdata.aspx?fid=38&id=355485 |

- **⚠️ 查證陷阱**：全國法規資料庫至今仍原樣顯示已失效的第 30 條第 2 至 6 項，
  不加任何失效標註。**只查該站會得到「10 是對的」這個錯誤結論。**
  條文是否有效，權威在憲判主文，不在法規資料庫的顯示
- **待拍板的四項**（編號沿用
  `docs/constitution-features/_archive/063-required-for-ruling-legal-accuracy.md` 第五小節）：

| 代號 | 待拍板問題 |
|---|---|
| L1 | **（2026-09-23 更新問法）法庭已連續七則判決都採「拒絕參與評議者不計入現有總額」，站上要不要照法庭的算法寫？**<br>證據：115 憲判 6 理由【30】已實跑自一手來源確認：「本庭現任大法官8人，因其中3人持續拒絕參與評議……應由實際參與評議之大法官5人作成本判決，合先敘明（本庭114年憲判字第1號、115年憲判字第1號至第5號判決參照）。」該括號把 114憲判1 與 115憲判1 至 5 全部列為先例，加上 115憲判6 本身即七則。<br>原問法（保留原句）：「「現有總額」現在是 8（在職人數）還是 5（扣除持續拒絕參與評議者）？114 憲判 1 理由【50】的認定是否及於其他案件」——該問法問的是「是否及於其他案件」，七則判決已回答了法庭自己怎麼做；仍待拍板的是**站上要不要照寫**，那是編輯決定，不是法律解釋 |
| L2 | 依 L1 的答案，「三分之二以上」遇到非整數時如何進位 |
| L3 | 114 憲判 1 該描述為「全部違憲」還是「部分違憲」。第 30 條第 1 項未被聲請、未受審查、仍有效 |
| L4 | 站上還能不能說憲法法庭「實質上無法做出任何判決」。民國 115 年已有六則判決，最近一則 115-08-14 |

- **目前的擋法**：`src/data/future.ts` 的 `RULING_THRESHOLD.headcount` 為 `null`。
  渲染端 `src/components/future/RulingThresholdNote.tsx` 在 `null` 時完全不顯示人數，
  改敘述條文給的比例。站上寫「換算成具體人數須經法學確認，本站不列。」
- **誰能做**：法學協作者拍板 L1 到 L4 → 工程師填 `headcount` 並改文案
- **卡在**：需要一位法學背景的人拍板
- **解除方式**：拍板後把結論寫進本節，再把 `headcount` 從 `null` 改為拍定的數字
- **驗證**：
  ```bash
  # headcount 仍為 null 時，站上不得出現任何推算人數
  grep -n 'headcount' src/data/future.ts
  grep -rnE '需 *[0-9]+ *(人|名).*(判決|同意)|[0-9]+ *名大法官同意' src/ ; echo "exit=$? （1 = 0 筆，正確）"
  ```
  `headcount` 不是 `null` 而本節沒有對應的已拍板記錄，即為失敗

---

---

## P1 — 資料有遺失風險

### P1-1　搶救內容尚未搬回試算表　🔔 明天的第一項工作

> ⚠️ **2026-09-04 更正：P1-1 已完成。標題的「尚未搬回」與「🔔 明天的第一項工作」都已不成立。**
> 回填已於 2026-09-01 結束。本檔 `:105-108` 逐項記錄查核結果，`:110` 寫明「回填工作到此結束，SSOT 內容面已無待辦」。
> 本檔文末「已完成項目」摺疊區也列有「**P1-1** 搶救內容回填試算表」。
> 10 格中 6 格逐字相符，d7 vibe 已更新，tldr 那格由 `site_tldr` 的結構變更取代（見 P1-5）。
> 本節以下全部保留，記錄的是回填前的狀態。
> 本次更正見文末「進度紀錄」的 2026-09-04 一列。

- **狀態**：已備份、已擴充，**未搬回**
- **完整清單**：[`../content-rescue/ssot-backfill.md`](../content-rescue/ssot-backfill.md) —— 共 **10 格**，含儲存格位置與可直接複製的內容
- **範圍已擴大**：原本只有 3 格 owl 短評，2026-08-31 追查後發現 d7/d8/d9 的 abstract 與 tldr 三重點也只存在於 repo（皆自 commit `75df766` 還原），故回填範圍為 10 格
- **誰能做**：只有你（Drive connector 無寫入儲存格能力，只能讀）
- **這是解除「不能跑 sync」限制的前提**
- **不做的後果**：產線接通後這批內容將被**第三次**覆蓋（前兩次沿革見清單檔）

### ~~P1-2　5 筆短評有兩個版本，需編輯台裁決~~ ✅ 已決定（2026-09-01）

- **決定**：**採用試算表版。**
- **受影響**：`d1` `d2` `d4` `d5` `d6`
- **不需要動手** —— 同步程式一接通，就會自動用試算表版覆蓋網站版
- **網站版已完整備份**：[`../content-rescue/owl-comments-website-version.md`](../content-rescue/owl-comments-website-version.md)
- **例**（d1）：
  - 網站版（將被覆蓋）：「憲法法庭沒死，只是被鎖在抽屜裡——這篇說的是誰把鑰匙拿回來了。」
  - 試算表版（採用）：長期關心司法議題的張娟芬老師寫給非法律人的你瞭解！

⚠️ **副作用，之後看 PR 時會遇到**：`d7`／`d8`／`d9` 的引號口語版已於 8/31 回填進試算表，所以覆蓋後全站會變成「`d7`–`d9` 是口語、其餘是說明性」。要不要統一另外再說，備份檔裡有完整說明。

### P1-6　確認網站版短評是不是 AI 生成的　🔍 你要查的

- **狀態**：待你確認
- **要查什麼**：`d1` `d2` `d4` `d5` `d6`（以及同風格的 `d7` `d8` `d9`）那批「」引號版短評，是人寫的還是 AI 生成的
- **為什麼要查**：若是 AI 生成而未經審閱，那就跟 `h2` 的法律錯誤、`d1` 的虛構出處是同一類問題 —— 以專業口吻寫出來、但沒有人背書的內容
- **全文在哪**：[`../content-rescue/owl-comments-website-version.md`](../content-rescue/owl-comments-website-version.md)
- **已查到的線索**：
  - 進入 repo 的時間點是 `75df766`（2026-04-16），commit 訊息寫「replace shared owl_comment/vibe/abstract **placeholders** with unique per-article copy」
  - **該 commit 沒有 `Co-Authored-By` 標記** —— 相對地，已確認為 agent 所寫的 `58c433e`（反方意見）就有明確的 `Co-Authored-By: Claude Opus 4.6`
  - 所以**從 git 紀錄判斷不出來**，需要你回想或另外查
- **可參考的特徵**：這五則句構高度一致（白話重述＋破折號＋一句收尾，整句用「」包起來）。可能是同一人一次寫完，也可能是生成的
- **若確認是 AI 生成**：因為已決定改用試算表版，這批內容本來就會被覆蓋掉，屆時問題自然消失。但仍值得知道 —— 因為要確認**同一批作業裡還有沒有別的東西**是這樣進來的

### P1-3　`opposing_views` 無處可存

- **狀態**：待架構決定
- **範圍**：僅 `d1` 一筆，2 個觀點，1,010 字元
- **問題**：`scripts/sync-content.mjs` 的輸出欄位中**沒有** `opposing_views`，跑 sync 會直接抹除
- **難點**：資料是巢狀結構（`stanceLabel` / `summary` / `fullArgument` / `source{}` / `editorialNote` / `editorialSources[]`），平面試算表放不下
- ~~**附帶問題**：其 `source` 為佔位資料~~ → **已升級為獨立項目 P0-5**（對外可見、傷專業信任，不該埋在架構問題底下）
- **渲染位置**：`src/app/present/[id]/page.tsx`、`src/components/SharedPresent.tsx`
- **備份**：`docs/content-rescue/track2-rescue.md` 內含完整 JSON

**2026-09-01 —— `Track 2_opposing` 這個解法重新打開討論：**

captain 提出：「**我從來不想收集反方意見**」。查證後這不是矛盾，而是兩件事被混在一起了：

| | 誰決定的 | 狀態 |
|---|---|---|
| **呈現**反方意見 | 0416 會議 46:12 的決定，feature `015` 已實作、`019` 為 captain 自行開立的後續 | 已上線 |
| **用試算表收集**反方意見 | **沒有人要求過** —— 是 design.md（2026-08-31）為了解決「`opposing_views` 在試算表無處可放」而提出的機制 | 待決定 |

0416 的原始決定是「**編輯加工**」而非「收集投稿」，紀錄明載由**允中整理材料**。若內容是編輯部策展、而非投稿者填寫，那麼「開一個分頁讓人填」本來就是錯的機制。

**已決定（2026-09-01）：不建 `Track 2_opposing`，不收集反方意見。** 已自 design.md 移除。

**連帶**：施工項目 6 取消，工程的人工前置歸零，可立即開工。

**尚待處理**：`d1` 那筆 `opposing_views` 目前直接躺在產物 `discussions.json` 裡（違反不變式 #2），且掛著虛構出處 —— 見 **P0-5**。不可留給 sync 順手抹掉：那等於用一次靜默覆蓋去修一個靜默錯誤，正是本次體檢要根除的模式。

### P1-4　`vibe` 存在兩套分類系統

- **狀態**：未統一
- **json 使用**：`🔥 公民必讀` `🌍 國際視角` `💬 正反交鋒` `📖 深度解析` `📣 懶人入門`（試算表**完全沒有**這 5 個）
- **試算表使用**：`💡 腦袋升級` `🎯 精準短評` `🔭 他山之石` `🔥 戰火猛烈`
- **分布**：`d1`–`d9` 用新的，`d11`–`d17` 用舊的
- **判讀**：有人設計了更細的分類但只做了一半
- **誰能做**：編輯台決定最終分類表 → 工程師建立選項限制


### ~~P1-7　`/future` 的「歷史脈絡」區塊對所有案件都不顯示~~ ✅ 已解決（2026-09-03）

- **狀態**：**整組跨軌道連結已移除**，本項隨之消滅。見 `docs/constitution-features/_archive/038-remove-ai-generated-cross-track-links.md`（PR #34，2026-09-03 合併）
- **不是修好鍵值，是移除整個功能** —— captain 裁示「不要現有的 AI 生成跨軌道連結」，之後是否重做需討論

<details>
<summary>原始問題記錄</summary>

- **成因**：`src/data/cross-track-links.ts` 的 `CASE_TO_HISTORY` 以 `c02`…`c31` 為鍵，
  但 `src/data/future.ts` 的案件 id 格式是 `114憲立3`、`112憲民489`。**兩邊零個相符**
- **證據**：對全部 39 件待審案件呼叫 `getLinksForCase`，每一件都回傳 0 筆；
  渲染後 `/future` 的「歷史脈絡」區塊出現 0 次
- **影響**：三軌之間的跨軌導覽在 `/future` 這一側完全失效。頁面不會壞，區塊直接不存在
- **附帶**：`h2` 自資料移除後，`/present/d2` 與 `/present/d5` 各少一條 T1 連結（各自仍留一條，區塊不會空）
- **誰能做**：工程。**但範圍比原本記的更大**

**2026-09-02 追查結果：不只是鍵值對不上。**

`c02`–`c31` 是 `/future` 最早以**虛構案件**建置時的編號。commit `46a23e6`
（`feat(T3): replace synthetic cases with real Constitutional Court data`）
把虛構案件換成真實待審案件後，對應表沒有跟著更新。註解中的「代理孕母」
「跨性別身分證」即為當初編造的案件題目 —— **那 15 筆對應從未連到任何真實案件**。

另有兩項證據顯示整組對應並非其檔案自述的「人工策展」：`h2` 的註解寫「言論自由」，
但 `h2` 是釋字第 272 號軍事審判案（做對應者看到的是尚未回流修正的錯誤資料）；
`006` 的 review 判定 MET 的依據是「對應表有 15 筆」，而非「這 15 筆連得到東西」。

**captain 於 2026-09-02 裁示：移除現有的 AI 生成跨軌道連結，之後是否重做需討論。**
已開票 `docs/constitution-features/038`（標注 ⚠️ 需要討論）。本項待該票完成後結案。

</details>


### P1-8　盤點全站沒有 SSOT 來源的內容　🔴 防止 AI 幻覺內容上線

- **狀態**：已完成初步盤點（2026-09-02），**待決定每一項怎麼辦**
- **captain 裁示**：全面防止 AI 生成的幻覺內容上線

**為什麼需要這一項**：目前只有 `history.json` 與 `discussions.json` 有 SSOT 來源，
會經過同步的 17 條檢查與 PR diff 審閱。**其餘所有內容都沒有這道關卡** ——
沒有人核可、沒有佔位掃描、改了也不會出現在任何 diff 審查流程裡。

已經發生三次同型事故，全部出自無 SSOT 來源的內容：

| 事故 | 內容來自 |
|---|---|
| `某學者，某大學法律系` 上線四個月 | `015` 設計文件的 Sample data → 直接寫進 `discussions.json` |
| 跨軌道連結 15 筆指向虛構案件 | `006` 產生的 `cross-track-links.ts`，自述「人工策展」但無證據 |
| `h2` 被當成言論自由案 | 依據網站上未回流修正的錯誤資料所做的判斷 |

#### 初步盤點：`src/data/` 的八個檔

| 檔案 | 行數 | 來源 | 內容性質 |
|---|---|---|---|
| `history.json` | 401 | ✅ SSOT_收集區 | 有把關 |
| `discussions.json` | 192 | ✅ SSOT_收集區 | 有把關 |
| `future.ts` | 432 | ⚠️ 無 | 待審案件、大法官名單、危機統計 |
| `opinions.ts` | 248 | ⚠️ 無 | 意見光譜資料 |
| `controversy-timeline.ts` | 231 | ⚠️ 無 | 爭議事件時間軸 |
| ~~`cross-track-links.ts`~~ | — | — | **已於 2026-09-03 移除**（038／PR #34） |
| `contributors.ts` | 40 | ⚠️ 無 | 貢獻者名單 |
| `launch-status.ts` | 10 | ⚠️ 無 | 上線狀態旗標（非內容） |

#### 初步盤點：寫死在程式碼裡的中文

以「連續 6 字以上的中文」計數，前段如下：

| 檔案 | 段數 |
|---|---|
| `src/components/opinion-lazybag/DecisionFlowchart.tsx` | 35 |
| `src/app/future/page.tsx` | 30 |
| `src/components/opinion-lazybag/StanceSpectrum.tsx` | 23 |
| `src/app/preview/page.tsx` | 17 |
| `src/app/present/page.tsx` | 17 |

前兩個特別值得看 —— `opinion-lazybag` 是**解釋大法官意見立場**的視覺化元件，
內容是法律判斷。它來自 `docs/constitution-features/_archive/014` 與 `027`，
**與 `015`（`某學者` 事故）是同一批作業**。

#### 要決定的事

盤點只是起點。每一項都要回答同一個問題：

> **這段內容是誰寫的？依據什麼？有沒有人用外部來源查證過？**

三種可能的處置，需逐項判斷：

1. **搬進 SSOT** —— 適用於會持續更新、且屬編輯台職責的內容（例如 `future.ts` 的待審案件）
2. **標注來源並凍結** —— 適用於一次性、有明確依據的內容（例如爭議時間軸）
3. **移除** —— 適用於查無依據者（`cross-track-links.ts` 已循此路，見 `038`）

**不要一次全做。** 建議先處理 `opinion-lazybag` 那兩個檔 ——
內容是法律判斷、段數最多、且與已知事故同一批作業。

#### 驗證

盤點指令可重跑：

```bash
# src/data/ 各檔的來源
ls -1 src/data/

# 程式碼內寫死的中文段落計數
for f in $(grep -rl '[一-鿿]' src/app src/components --include='*.tsx'); do
  echo "$(grep -coE '[一-鿿]{6,}' "$f") $f"
done | sort -rn | head -12
```

> **2026-09-30 補述（feature `053` design）：逐項處置表已產出，尚未施工。**
> 處置表在 `docs/constitution-features/053-p1-8-non-ssot-content-disposition.md` 的 `## Design` 第五節。
> 上面的盤點表已不完整：`src/data/` 現有 14 個檔，含中文的元件檔有 44 個。以 `053` 的表為準。
> 三項決定待 captain 在 `053` 的 gate 拍板：規則 5 管哪些字（G1）、AI 寫的有來源事實陳述能否留在試算表與 T3 以外（G2）、`053` 是否列為 P3-8 的解除條件（G3）。
> 狀態仍是「待決定每一項怎麼辦」，直到 gate 通過。本項的結案條件見 `053` 的 AC-8。原文保留。

### P1-9　`/opinion-lazybag` 的意見光譜已移除，尚未補回　🔴 發布檢查表不要漏掉

- **狀態**：待 `049` 重建資料後補回
- **做了什麼**：`065` 於 2026-09-23 把 `/opinion-lazybag` 的「大法官怎麼想的」整段移除，首頁 CTA 也不再承諾「大法官意見的光譜分佈」。captain 已核可。
- **為什麼移除**：該段的 14 位具名大法官名單對 113憲判9 與 114憲判1 **兩個判決都不成立**。4 位（黃虹霞、吳陳鐶、蔡明誠、林俊益）不在任一合議庭；漏列 113憲判9 合議庭 5 人（含主筆蔡宗珍）；呂太郎、楊惠欽被標「不同意見」但未提出任何意見書。這是公開頁面上對真實公職人員的不實陳述。
- **檔案沒刪**：`src/components/opinion-lazybag/StanceSpectrum.tsx` 保留，未被任何檔案 import。
- **誰補回**：`docs/constitution-features/049-opinion-lazybag-content-provenance.md`。一手來源是 113憲判9 判決書頁面的「憲法法庭113年憲判字第9號判決主文立場表」PDF（`https://cons.judicial.gov.tw/docdata.aspx?fid=38&id=352966`）。
- **對發布的影響**：`/opinion-lazybag` 不在 `src/data/launch-status.ts:3` 的 `PUBLIC_PAGES`，本項不擋發布。列此是為了避免發布檢查表把「意見光譜」當成既有功能。
- **驗證**：`grep -rn 'StanceSpectrum' src/` 只應命中元件檔本身。


---

### P1-9　憲法法庭年度產能的正確口徑與數字（事實待拍板）

- **狀態**：**待人工拍板** — 站上已先移除無來源數字，不要在拍板前填任何數字
- **影響**：`/future` 的「案件持續積壓」區塊原本寫一句沒有來源的年度產能數字。該句已於 feature `066` 刪除。刪除後該段不再給年數，讀者拿不到「要多久才消化得完」的量級
- **證據**：專案內有三個互斥的產能數字

| 來源 | 數字 | 隱含的年度產能 |
|---|---|---|
| `src/app/future/page.tsx`（已刪除） | 約 30~40 件 | 30~40 件 |
| `src/data/future.ts` 的 `estimatedClearanceYears: 3.4` | 473 ÷ 3.4 | 約 139 件 |
| `src/data/future.ts` 的 `avgDaysPerCase: 120`（經 `BottleneckFunnel.tsx:35` 換算） | 473 × 120 ÷ 5 位大法官 ÷ 365 | 換算得 31.1 年 |
| 憲法法庭判決清單實跑計數（2026-09-21 取證） | 111 年 20 則、112 年 20 則、113 年 11 則 | 11~20 則 |

- **判斷**：三個站上數字彼此矛盾，且都與判決清單的實際則數對不上。根本原因是「處理量」沒有定義口徑 —— **判決**（憲判字）、**結案**（含不受理裁定）、**受理**三者相差一個量級
- **要決定的是**：（1）站上講「處理量」時採哪一個口徑；（2）該口徑下的數字與來源；（3）`estimatedClearanceYears` 與 `avgDaysPerCase` 是否一併重設或刪除
- **誰能做**：熟悉憲法法庭統計的人拍板口徑 → 工程師改 `future.ts` 與 `/future` 文案
- **卡在**：需要一個人決定口徑。工程師無法代拍 —— 換一個數字只是把無來源數字換成另一個無來源數字
- **相關**：P0-7（判決門檻的具體人數待法學確認）同屬「數字須人工拍板」類
- **驗證**：本區塊是這條檢查的**唯一定義處**。
  `docs/constitution-features/_archive/066-quiz-timeline-voided-quorum-present-tense.md` 的 AC6 第 2 條
  只引用這裡，不另存一份。

  ```bash
  # 拍板前：站上不得再出現無來源的年度產能數字
  grep -nE '每年[^。]*[0-9]+[^。]*件' src/app/future/page.tsx   # 應為 0 筆
  ```

> **2026-09-30 補述（feature `053` design）：`/future` 仍顯示一個由 `avgDaysPerCase` 算出的年數。**
> `src/components/future/BottleneckFunnel.tsx:35` 以 `CRISIS_STATS.avgDaysPerCase` 算年數，`:51` 顯示「年」。
> 上面的 `grep` 只查 `src/app/future/page.tsx`，抓不到這一處。
> 已定方向：`053` 的 D8 與 C3 移除 `avgDaysPerCase`、`estimatedClearanceYears` 兩欄與這個年數顯示。尚未施工。
> 驗證目標：`grep -rn 'avgDaysPerCase\|estimatedClearanceYears' src` 無輸出（`053` 的 AC-3 第一條）。原文保留。

---

### P1-10　內容查核找到的法律事實錯誤（feature `067`）　🔍 逐項待修

- **狀態**：**待修**。`067` 只建查核工具，不修法律內容。下列每一項都已由工具實跑定位
- **怎麼重跑**：`node scripts/content-audit.mjs check` 跑機器判得了的六條規則（M1–M6）。
  有失敗時離開碼為 1。規則定義見 `scripts/content-audit.mjs`，本節只引用代號
- **優先級**：已綁進上線條件（captain 2026-09-29 決定）。見 P3-8 的解除條件二。M 層任一失敗，不可移除 noindex

| # | 位置 | 錯在哪 | 規則 | 修正途徑 |
|---|---|---|---|---|
| 1 | `src/data/controversy-timeline.ts:152`／`:164` | `evt-09`（2024-12-20）排在 `evt-10`（2024-10-31）之前。元件不排序，`/controversy-timeline`（公開頁）依陣列順序顯示 | M4 | PR |
| 2 | `src/components/future/RulingThresholdNote.tsx:56` | `/future`（公開頁）同一段寫「114 年 1 月 23 日」「114 年 12 月 19 日」與「2025-12-19」，民國與西元混用、未換算 | M5 | PR |
| 3 | `src/data/threshold-analysis.ts:238` | 同一段寫「1952-04-16」「1948-09-16」與「民國 90 年 4 月」，未換算。顯示於 `/past/thresholds` | M5 | PR |
| 4 | `src/data/controversy-timeline.ts:144`、`:156`、`:180`，`src/data/quizzes/controversy.ts:87`，`src/data/future.ts:416` | 立法院對大法官提名做了什麼，各處說法不一致：「不審查」「投票否決」「拒絕行使同意權」。哪一種正確、或是否分屬不同時點，需對照立法院議事紀錄判定 | L1（人判） | PR |
| 5 | `src/data/threshold-analysis.ts:323-336` | 門檻期 `id: 'current'` 把已失效的第 30 條第 2 項標為現行門檻（`label: '10 人 9 人'`、`effectiveTo: null`）。`/past/thresholds` 全頁沒有任何失效敘述。`066` 的 `check-voided-floor.mjs` 當時未跑這條路由 | 無（屬 `066` 的錯誤類型） | PR，另開票。修它會動到 `tests/threshold-analysis.test.mjs` 以 `'current'` 為錨的斷言 |
| 6 | `src/app/about/page.tsx:38` | 讀者看得到的文字請讀者去看 `about-content.md` 的舊位置。該檔已封存到 `docs/_archive/`，內容只有「（待撰寫）」。`067` 只修註解內的路徑，這一處是渲染文字，未改 | M6 | PR，需先決定文案 |

> ⚠️ 2026-09-29 補述（`068`）：上表第 5 項由 `068`（`docs/constitution-features/_archive/threshold-page-voided-quorum-current.md`）修正，
> 分支 `spacedock-ensign/threshold-page-voided-quorum-current`，合併 PR 待開。
> 修正後該期 id 為 `fixed-floor`、終點 2025-12-19，頁面在時期卡片與「這張圖不包含什麼」一節寫明已失效；
> `check-voided-floor.mjs` 七條路由 exit 0。
> 同一修正使第 3 項的行號由 `:238` 移到 `:247`，內容未改，仍待修。原表保留。

- **全站紀年慣例**：已定（captain 2026-09-29 決定；判決字號寫法 captain 2026-09-30 確認）。
  正本見 `docs/project/content-conventions.md`，本節不複製規則。
  `docs/content-audit/2026-09-29-reading-list.md` 的 L4 節列出現況，不符慣例處是待修項目
- **人讀的部分**：因果敘述、法律效果的精確度、語氣與立場，機器找不到。
  逐檔閱讀清單見 `docs/content-audit/2026-09-29-reading-list.md` 的 H 節
- **驗證**：
  ```bash
  node scripts/content-audit.mjs check ; echo "exit=$?"   # 全部修好時為 PASS、exit=0
  ```

---

## P2 — 結構性問題（不修就會再發生一次）

### P2-13　試算表保護範圍只到第 1000 列

- **狀態**：Deferred risk。無 feature 票，負責人未定（2026-09-29 由 feature `054` 登錄）
- **問題**：captain 設定 `R2:R` 這類開放範圍後，Google 試算表把它存成 `R2:R1000`。
  feature `050` 的 9 個欄範圍都是開放範圍，全部受影響。3 個標題列範圍是封閉範圍，不受影響
- **影響**：第 1001 列之後的列不受保護。那些列的公式欄與審核欄，投稿者改得動
- **現況**：三個分頁的資料列最多 44 列（`Track 2_discussion` 的 `d44`），遠低於 1000
- **升級條件**：任一分頁的資料列接近 1000 列。處置屆時再定：重設範圍的結束列，或改用整欄範圍
- **來源**：captain 經 FO 轉述，記錄在 [`050-ssot-approval-deployment.md`](../constitution-features/_archive/050-ssot-approval-deployment.md)〈部署窗口記錄：S7／S8 回報與 S9 執行結果〉第二節

### P2-14　Apps Script 沒有欄位標題的別名表

- **狀態**：Deferred risk。無 feature 票，負責人未定（2026-09-29 由 feature `054` 登錄）
- **問題**：`scripts/apps-script/approval-workflow.gs` 的 `resolveApprovalHeaders_` 沒有別名表。
  `scripts/sync-content.mjs` 有別名表（例如 `review_decision` 與 `review decision` 都收）。
  兩支程式對同一列標題的容忍度不同
- **影響**：有人改了某個標題字串，Apps Script 可能無聲失效，同步程式仍然通過。兩邊不會互相提醒
- **現況**：feature `050` 實測，正式表三個分頁的 18／21／12 個標題字串同時通過兩支程式
- **升級條件**：部署後有人改動三個分頁上任何一個標題字串
- **來源**：[`050-ssot-approval-deployment.md`](../constitution-features/_archive/050-ssot-approval-deployment.md)〈十二、J1-J2 的處置〉的「J1 第二處」

### P2-1　Track 1 完全沒有把關

> ⚠️ **2026-09-04 更正：P2-1 已於 2026-09-02 解決。**
> 過濾條件已改為嚴格模式，`status` 空白不再放行。改動在 PR #32。
> 驗證指令：`grep -n "isApproved" scripts/sync-content.mjs`。
> `scripts/sync-content.mjs:354` 的函式是
> `return (record.status || '').trim().toLowerCase() === 'approved';`。
> Track 1 與 Track 2 都用它過濾，見同檔第 478、532、601 行。
> 本節以下全部保留，記錄的是修好之前的狀態。
> 本檔「已完成項目」摺疊區也已記為完成。本次更正見文末「進度紀錄」的 2026-09-04 一列。

- **證據**：`scripts/sync-content.mjs`

  ```js
  // Track 1 — 沒有把關
  .filter(row => !row.status || row.status.toLowerCase() === 'approved')
  // Track 2 — 有把關
  .filter(row => row.status && row.status.toLowerCase() === 'approved')
  ```

- **問題**：`SSOT_Editor` 的 Track 1 **沒有 `status` 欄位**，所以 `!row.status` 永遠成立 → 每一列無條件放行
- **後果**：這就是 P0-1 那 15 筆壞資料能上線的原因
- **修法**：Track 1 加 `status` 欄，並把過濾條件改為嚴格模式

**2026-09-01 更新 —— 半套已完成，但危險反而提高了：**

- ✅ `SSOT_收集區` 的 Track 1 **已有 `status` 欄**，h1–h46 多數標為 `Approved`
- ❌ 但 `sync-content.mjs` 的過濾條件**沒改**，仍是寬鬆模式：

  ```js
  .filter(row => !row.status || row.status.toLowerCase() === 'approved')
  //              ^^^^^^^^^^^ 空白 = 放行
  ```

- 🚨 **h2 的 `status` 目前是空白** —— 就是那筆待法學確認的釋字272（P0-2）

  若空白是刻意用來「先擋著、等確認」，**這個意圖不會生效**：寬鬆過濾會照樣放行。
  有了 `status` 欄卻配寬鬆過濾，比完全沒有欄位更危險 —— 人會以為擋住了。

  （附帶：`收集區` 的 h2 內容**已是改正後的訴訟權版本**，所以真放行反而會修好 h2。但「擋不住」這個機制缺陷與內容對錯無關，仍須修。）

- **修法不變，且更急**：過濾改為 `row.status && row.status.toLowerCase() === 'approved'`，與 Track 2 一致

> ⚠️ **2026-09-04 更正：上面這句「修法不變，且更急」已經執行完畢。**
> 過濾條件已於 2026-09-02 改為嚴格模式，與 Track 2 一致。見本節開頭的更正段。

### P2-2　兩張 SSOT 落差巨大

| | 收集區 | Editor |
|---|---|---|
| Track 1 | 42 列 | 25 列 |
| Track 2 | 44 列 | 17 列 |
| h2 釋字272 | 已改正 | 仍是錯的 |
| d3（郭銘松 Part II） | 有完整內容 | `status` 空白 → 未上線 |
| d18 | 有 | 無 |

- **`收集區` 才是內容真相，`Editor` 又舊又壞**

### ~~P2-3　`收集區` 的欄位標題含註解，技術上不能當 sync 來源~~ ✅ 已定案（改由程式處理）

- **證據**：標題是 `id (給系統看的編號)`、`content （現有為AI生成）`、`owl comment (允鍾如果有靈感可以寫一句短評)`
- **問題**：sync 用 `row.id`、`row.content` 精確比對標題字串，這些全都會抓不到值
- ~~**修法**：標題清乾淨，註解移到「使用說明」分頁或儲存格註解~~

**2026-09-01 改採相反方向 —— 中文說明保留，由程式解析。**

captain 指出那些中文是寫給學者老師看的，刪掉編輯端就失去欄位指引。而且「大家記得不要在標題加註解」是一條沒人在看的人為約定，本身就違反 design.md 不變式 #6（約定必須可被機器驗證）—— 原修法把成本推給人，還留了一個會靜默失效的缺口。

改為**最長前綴比對**：預期欄位表已知，故不必猜註解從哪開始；解析不出來就中止並指名，不靜默把整欄變空。規則與實測見 [design.md 第二節](../content-pipeline/design.md)。

**已實測**（以現行 `parseCSV` 與真實標題，非等價重寫）：22 個真實標題全數正確；無括號、全形空格、破折號、中括號、大小寫、`owl` 前綴混淆等 6 種變形皆正確；真實錯字 `ruling_di` 正確中止。

**你不用改試算表上的任何標題。**

### P2-4　「必填」用底色標記，機器讀不到

- **現況**：`使用說明` 分頁寫「粉紅底色欄位：必填／黃底色欄位：選填」
- **問題**：顏色無法被 sync 驗證，複製時也不一定帶得走 → 這個約定**無法被強制執行**
- **修法**：改用獨立欄位或在 sync 加必填驗證

### P2-5　`.env.local` 只在你本機，其他人跑不了 sync

- **內容**：`TRACK_1_CSV_URL`、`TRACK_2_CSV_URL`（值不記錄於此）
- **後果**：協作者拿到 repo 也無法同步內容，這條產線實質上只有你一個人能操作
- **修法**：`.env.example` 記錄變數名稱與取得方式，或改用可公開的發布網址

### P2-6　sync 已將近 4 個月沒跑

- **證據**：`git log -1 -- src/data/discussions.json` → 2026-05-02
- **後果**：`收集區` 之後的所有編輯都沒有上線，包含專家對 h2 的改正

> ⚠️ **2026-09-04 更正：P2-6 已不成立。sync 已於 2026-09-02 跑過。**
> 本節自訂的驗證指令 `git log -1 -- src/data/discussions.json` 現在輸出
> `77d9cea`（2026-09-02）「首次以修正後的產線同步內容（25 → 40 筆）」，不是原文寫的 2026-05-02。
> 該批內容於 2026-09-03 隨 PR #33 上線，含專家對 h2 的改正。
> 原句保留。本次更正見文末「進度紀錄」的 2026-09-04 一列。

### P2-7　殭屍分頁與備份檔名

- `SSOT_Editor` 的 `工作表3` 是 `Track 1_history` 的舊複本（只有 h1–h14）
- `20260803中研院討論會/10篇憲法敘事專題篩選池_備份` — 手動備份是沒有版控時的求生反應
- Track 1 的 id 跳號：缺 `h8` `h9` `h12` `h13`

### P2-8　`npm run build` 會執行 sync ⚠️ 這是壞資料能自動上線的真正原因

- **狀態**：已暫時緩解（Vercel 環境變數停用），**尚未從根本解決**
- **證據**：`package.json`

  ```json
  "build": "node scripts/sync-content.mjs && next build"
  ```

- **意義**：Vercel 每次部署都執行 `npm run build`，因此**每次部署都會重新抓一次試算表資料**。不需要有人手動跑 sync，只要有人推 code 觸發部署，壞資料就會自動上線 —— 而且沒有人看過 diff、沒有人核可
- **這解答了體檢時未解的疑問**：壞資料如何在無人操作的情況下抵達線上
- **暫時緩解**：Vercel 的 `TRACK_1_CSV_URL` / `TRACK_2_CSV_URL` 已改名加 `_disabled`（2026-08-31），sync 會 skip 且退出碼為 0，部署不受影響（已實測）
- **根本解法**：[design.md](../content-pipeline/design.md) 不變式 #1 —— 部署不得執行 sync。對應施工項目 8

> ⚠️ **2026-09-04 更正：P2-8 已從根本解決，不再只是「暫時緩解」。**
> 上面「證據」引的 `"build": "node scripts/sync-content.mjs && next build"` 已不是現況。
> `package.json` 的 `build` 現在是 `"next build"`，不含同步。改動在 PR #32，對應施工項目 8。
> 驗證方式：`npm run build` 前後跑 `shasum -a 256 src/data/*.json`，兩次相同。
> 2026-09-04 於 feature 041 的 worktree 實測，兩檔指紋前後皆未變。
> 「暫時緩解」所指的 Vercel `_disabled` 環境變數已不是防線，因為部署本身不再執行同步。
> 原句保留。本次更正見文末「進度紀錄」的 2026-09-04 一列。

### P2-9　編輯台沒有預覽介面，核可的人看不到成品

- **狀態**：已納入設計，待施工
- **問題**：核可者只能看試算表儲存格，無法看見網站呈現。這是 test 字串與佔位摘要能通過核可的根源
- **既有的 `/preview` 路由不是解答**：它是寫死假資料的視覺風格對照頁，與實際內容無關
- **解法**：PR 的 Vercel preview 網址（[design.md](../content-pipeline/design.md) 第五節）。已確認不需獨立 staging

> ⚠️ **2026-09-04 更正：P2-9 的「待施工」已不成立，但殘留風險仍在。兩面都要看。**
> **已不成立的部分**：解法不需要寫程式。解法就是 PR 的 Vercel 預覽網址。
> `2026-09-03-editor-onboarding.md:381-382` 記載該流程於 2026-09-03 已實際使用：
> captain 對 diff、看預覽網址，再把預覽連結貼進群組給沒有 GitHub 帳號的學者。
> **仍然開著的部分**：這條路徑沒有機制保證。
> 同一份記錄 `:453` 逐字寫「誰負責把同步錯誤訊息與 PR 預覽連結轉貼給學者。這兩個環節完全靠人記得做」。
> 忘記轉貼，核可者就看不到成品，本節指出的根源就會重現。
> 這違反 `../content-pipeline/design.md` 不變式 #6（約定必須可被機器驗證），尚未有對應的票。
> 原句保留。本次更正見文末「進度紀錄」的 2026-09-04 一列。


### P2-10　`textbook.content` 走 `dangerouslySetInnerHTML` 且不淨化

- **狀態**：未修。既有行為，非產線改造造成
- **位置**：`src/app/past/page.tsx` 第 199 行
- **問題**：同步不對內容做任何 HTML 淨化。`SSOT_收集區` 現在是唯一真相，
  且已有數十列待核可的投稿資料 —— **能編輯試算表的人就能在網站上執行 HTML**
- **目前風險有限**：網站尚未對外、試算表僅 owner 可存取。但 P3-1（分享給協作者）一旦執行，這條路就開了
- **驗證**：2026-09-02 掃描 41 筆 `content`，目前**無任何 HTML 標記**
- **修法**：同步時淨化，或渲染改用純文字。**應在分享試算表之前處理**

### P2-11　長標題的版面沒有人驗證過

- **狀態**：未驗證。**這是 2026-09-02 首次同步唯一完全拿不出證據的項目**
- **原因**：檢查畫面的 agent 無法產生截圖（環境的 Chromium 每次啟動即 SEGV）。
  它改以 `react-dom/server` 實際執行元件配真實資料、再用 jsdom 查詢 DOM ——
  **那能證明不會 crash、能數元素與讀文字，但不能證明版面**
- **範圍**：41 筆中 7 筆的 `title` 超過 30 字 —— `h36`(59)、`h33`(56)、`h29`(52)、
  `h34`(48)、`h35`(48)、`h42`(37)、`h43`(31)。其餘 34 筆為 9–29 字
- **風險位置**：該標題進 `text-4xl md:text-5xl`、`max-w-lg`、外層 `h-screen` 且 `overflow-hidden` 的 `h3`。
  桌機推算勉強可容，**手機（上下分欄）風險較高**
- **怎麼補**：在有瀏覽器的機器上跑 `npm run dev`，開 `/past` 看 2010s 與 2020s 區段，桌機與手機各一次
- **⚠️ 測試上的坑**：`src/components/LaunchGate.tsx` 在 hydration 前回傳 `null`，
  **所以 `curl` 對本站無效** —— 抓到的是 33KB 空殼，一個字的內容都沒有。
  要驗畫面只能用真實瀏覽器，或伺服器端渲染元件

### P2-12　核可沒有綁定內容版本　🟡 repo 實作完成

- **狀態**：Node、Apps Script 與 fixture 測試已完成。正式 SSOT 未套用新欄位或公式
- **問題**：現行同步只檢查 `status = Approved`。核可後修改同列發布內容時，舊核可仍可通過
- **設計**：[`040-approval-content-version-binding.md`](../constitution-features/_archive/040-approval-content-version-binding.md)
  採公式衍生 `status`，並由同步端獨立重算 SHA-256 指紋
- **完成條件**：
  1. Apps Script 與 Node 使用同一份 `fingerprint-v1` 規格
  2. 發布欄位變更後顯示 `Needs review`，舊核可無法同步
  3. 欠缺紀錄、偽造狀態及錯誤指紋都讓同步整份中止，且不改寫 JSON
  4. 在隔離測試表完成兩帳號 probe，保存不含帳號與正式 SSOT URL 的證據
     —— 2026-09-04 captain 裁決移出本項，改由 feature `044-approval-permission-two-account-probe` 承接
  5. captain 確認後才把欄位與公式套到正式 SSOT，並重新核可既有列
- **前置關係**：P3-1 開放多人編輯前必須完成本項與 P2-10。下次正式同步前也必須完成本項，
  以免協作者或責任編輯修改內容後沿用舊核可
- **尚待完成**：完成條件 4 由 feature 044 承接。captain 確認後才能執行完成條件 5

> ⚠️ **2026-09-29 補述：本項的「正式 SSOT 未套用」與「尚待完成」已不成立。原句與標題保留。**
> 完成條件 4：feature 044 已於 2026-09-21 完成兩帳號 probe，`verdict: PASSED`。
> 完成條件 5：feature 050 已於 2026-09-29 把欄位、公式與保護範圍套到正式 SSOT，並逐列重新核可 59 列。
> 040 已於 PR #43 合併（merge commit `e98ed02`）。同日在 main 實際同步一次：exit 0，40 筆與 16 筆，`src/data/` 無 diff。
> 五項完成條件全部成立。本項的標題「🟡 repo 實作完成」依本檔體例不改，以本補述為準。
> 證據見 [`050-ssot-approval-deployment.md`](../constitution-features/_archive/050-ssot-approval-deployment.md)〈部署窗口記錄（續二）〉。

---

## P3 — 協作與資料整理

### P3-1　Google Drive 資料夾沒有分享給任何人

- **證據**：`2026_憲庭加好友`、`SSOT_Editor`、`網站內容收集` 的權限皆為 `ipawei@gmail.com (owner)` 一人
- **矛盾**：表格取名 SSOT（single source of truth），卻沒有任何人拿得到
- **唯一的反向例外**：`網站內容收集/憲法題庫/` 與 `Past and Future of the TCC` 的 owner 是 `huichieh@gmail.com` → 目前協作是**單向**的（別人分享進來，你沒有開出去）
- **卡在**：需要協作者名單與 email

### P3-2　協作者身分待確認

| 線索 | 待確認 |
|---|---|
| `huichieh@gmail.com` | 是否為黃丞儀？（`收集區` d5 作者為黃丞儀，且有 20260803 中研院討論會） |
| 「允鍾」 | `收集區` 的 owl comment 欄標題寫「允鍾如果有靈感可以寫一句短評」 |
| 其他 | 撰稿人選盤點、受訪學者專家名單（在本機 `憲庭加好友文件/網站書籍策劃/`）尚未盤點 |

> ⚠️ **2026-09-04 更正：上表的 `憲庭加好友文件/` 已更名為 `Constitution_docs/`。**
> captain 於 2026-09-04 更名，目的是讓路徑不含中文字元。資料夾底下的子目錄與檔名仍是中文。
> 權威紀錄見 `00 Workspace/workspace-governance/GIT-BOUNDARIES.md`。
> 原表格保留，路徑請自行代換。
> 代換時要注意：更名時子目錄一併加了編號前綴。`憲庭加好友文件/網站書籍策劃/` 的現址是 `Constitution_docs/1_網站書籍策劃/`，不是 `Constitution_docs/網站書籍策劃/`。六個子目錄為 `0_會議紀錄與待辦/` 至 `5_archive/`，見 `GIT-BOUNDARIES.md:54`。

### P3-3　三處資料重複

| 內容 | 位置 A | 位置 B | 建議 |
|---|---|---|---|
| Constitution magazine 50 張照片 | Drive `其他參考內容/` | 本機 `憲庭加好友文件/` | 擇一（約 200MB） |
| 聊聊紀錄 | Drive `聊聊紀錄/` | repo `docs/meetup-chats/` | 擇一 |
| 黑客松提案 | Drive `黑客松提案文件/` | 本機 `g0v黑客松提案/` | 擇一 |
| 讀物清單 | 本機根目錄 | 本機 `網站書籍策劃/` | 擇一 |

> ⚠️ **2026-09-04 更正：上表的 `憲庭加好友文件/` 已更名為 `Constitution_docs/`。**
> 更名時間與依據同 P3-2 的更正段。原表格保留，路徑請自行代換。

### ~~P3-4　資料夾規劃方案未定案~~ ✅ 已定案

- **狀態**：**已定案**（2026-08-31），完整設計見 [`../content-pipeline/design.md`](../content-pipeline/design.md)
- **三項決定**：
  1. **驗證失敗即中止** —— 採用。這是本次唯一新增的常設檢查，已取得明確核可
  2. **`opposing_views` 攤平成 `Track 2_opposing` 分頁** —— 一列一觀點，以 `discussion_id` 標明歸屬，sync 讀取時分組還原
  3. **預覽用 PR preview，不做獨立 staging** —— 編輯台決策者可直接使用 GitHub
- **SSOT**：`SSOT_收集區` 改名為 `SSOT` 升為唯一真相，`SSOT_Editor` 封存
- **後續**：施工項目見 design.md 第七節，共 10 項，有嚴格相依順序

### ~~P3-5　`docs/constitution-features/` workflow 版本過舊~~ ✅ 已完成

- **狀態**：已於 2026-09-02 refit 至 `spacedock@0.28`
- workflow 已恢復使用。feature 040 正在其中推進
- **證據**：commit `1eff0e2` 與 `docs/constitution-features/README.md`

### P3-6　`收集區` 有 17 筆從未上線

- **狀態**：待確認
- **範圍**：`h30`–`h46`。`收集區` Track 1 實際有 42 筆（h1–h46，中間跳號），線上僅 25 筆
- **待確認**：這 17 筆是尚未核可，還是在人工複製時被遺漏
- **注意**：此為內容範圍問題，不在 P0-1 的修復範圍內

### P3-8　🚨 發布前必須移除 noindex

- **狀態**：**現在刻意保持著，不要動**（2026-09-01 確認）—— 目前就是不要讓 Google 搜尋得到。**等真的要對外發布時才移除**
- **解除條件**（2026-09-21 加入）：`../constitution-features/_archive/056-pre-launch-checklist.md` 第三節的 gate 執行清單 `G-1` 至 `G-8` 八項全數通過。八項未全數通過，不可移除這一行。移除後在該票的 Feedback Cycles 記下執行日期與 commit SHA
- **解除條件二**（2026-09-29 加入，captain 決定）：手動執行 `node scripts/content-audit.mjs check`，須印出 `PASS` 且離開碼為 0。未通過，不可移除這一行。本條不接 CI 或 build。移除前把執行日期、commit SHA 與輸出末行記在本項
- **原狀態**：已加入（2026-08-31），**發布時必須移除**
- **位置**：`src/app/layout.tsx` 的 `metadata.robots`

  ```ts
  robots: { index: false, follow: false },   // ← 發布前刪除這行
  ```

- **為什麼加**：查證發現專案原本無 `robots.txt`、無 `noindex`，且 metadata 含完整 OpenGraph／Twitter card（為分享而最佳化）。「不會被 Google 查到」當時僅成立於「尚無人公開張貼連結」。只要有人把網址貼上 Facebook 等平台一次即可能被收錄
- **驗證方式**：

  ```bash
  npm run build
  grep -o '<meta name="robots" content="[^"]*"' .next/server/app/index.html
  ```

  加入時應輸出 `noindex, nofollow`；**發布後應查無此標籤**
- **風險**：忘記移除會導致網站永遠不出現在搜尋結果。這是常見的上線事故，故獨立列項追蹤
- **程式碼內已加註解**指向本項目

### P3-7　`chapter` 欄位設計已被放棄

- **狀態**：待決定
- **現況**：僅 `h1`–`h14` 有值（如「第六課：民主政治與選舉」），`SSOT_收集區` 連此欄位都未建立
- **設計意圖**：Track 1「課本 vs 現實」對照結構中的課本章節
- **選項**：正式廢除（移除欄位與渲染），或補齊 42 筆
- **不宜維持現狀**：半數有值半數沒有，是最糟的狀態

> ⚠️ **2026-09-29 補述（feature 050）：`chapter` 欄現在有技術用途。原文保留。**
> feature 050 為了 Apps Script 在正式 SSOT 的 `Track 1_history` 建了一個 `chapter` 欄，部署時全欄空白。
> `chapter` 是 Track 1 內容指紋的欄位之一：見 `scripts/content-fingerprint.mjs:11` 與 `scripts/apps-script/approval-workflow.gs:5`。
> Apps Script 找不到它就不安裝公式。
> **所以「正式廢除」要連程式一起改。** 只刪試算表的欄，核可公式與同步會失敗。
> 「補齊」的話，填值會改變指紋，該列要重新核可。


### P3-9　首次同步發現的內容品質雜項

- **狀態**：全部未處理。不影響正確性，不擋發布
- **來源**：2026-09-02 首次正式同步後的逐筆檢查

| 項目 | 現況 |
|---|---|
| `h34`／`h35` 標題完全相同 | 兩者確為不同判決（釋字第708號對外國人、第710號對大陸人），`ruling` 與 `handwriting` 有區分，但大標一樣。2013 年區段會連著出現兩張看似相同的卡 |
| 33／41 筆沒有背景圖 | `reality.bgImage` 空字串，渲染成 `background-image:url('')`。畫面不破（有底色），但每張卡多一個失敗的網路請求。舊資料為 16／25（64%），現為 80% |
| `ruling_id` 兩種格式並存 | 9 筆有空格（`釋字第 261 號`）、32 筆沒有（`釋字第242號`）。恰為原本那 9 筆舊資料 |
| `h15` 的 `handwriting` 空白 | 既有狀況，非本次造成 |
| `vibe` 收斂至 4 種 | 由 9 種降為 4 種（`📣 懶人入門`×5、`📖 深度解析`×7、`🌍 國際視角`×2、`🔥 公民必讀`×1）。四種在 `VibeTag` 皆有對應顏色，不會破版，但標籤多樣性下降 |
| `/past` 預設展開的區段 | 由 1990s 變成 1980s，而 1980s 只有 1 筆。使用者一進頁面，第一個打開的區段只有一張卡 |

---

## 附錄：如何重跑這份體檢

```bash
cd Constitution

# Track 1 結構檢查
python3 -c "
import json,re
h=json.load(open('src/data/history.json'))
bad=[r['id'] for r in h if not re.fullmatch(r'\d{4}',str(r['reality']['year']).strip())
     or not str(r['reality']['ruling_id']).strip()]
print(f'{len(bad)}/{len(h)} 筆結構壞掉:',bad)"

# Track 2 佔位／測試資料檢查
python3 -c "
import json
d=json.load(open('src/data/discussions.json'))
for r in d:
    ab=r.get('abstract') or ''
    f=[]
    if 'test' in ab.lower(): f.append('TEST字串')
    if '快速了解最新判決的5個重點' in ab: f.append('佔位摘要')
    if f: print(r['id'],'->','、'.join(f))"

# sync 腳本沒有處理的欄位
python3 -c "
import json
d=json.load(open('src/data/discussions.json'))
sync={'id','category','title','author','year','abstract','link','views',
      'owl_comment','owl_depth_comment','vibe','sticky','full_content'}
for r in d:
    x=[k for k in r if k not in sync]
    if x: print(r['id'],'->',x)"

# 最後同步時間
git log -1 --format='%ad %s' --date=short -- src/data/discussions.json
```

---

## 建議處理順序

**2026-09-02 重排。** 產線改造已完成（design.md 施工項目 7、8、10），只剩項目 9。

### 現在

1. **P0-6** 補 `h28` 的正確標題 —— 目前以清空 `status` 擋住，該筆不上線
2. **P2-11** 在有瀏覽器的機器上看一眼 `/past` 的長標題版面 —— **唯一沒人驗過的**，7 筆超過 30 字，最長 59 字

~~完成施工項目 9~~ ✅ 2026-09-03 完成（PR #33／#34 皆已合併，`design.md` 第七節全部結案）項目

### 卡在人，越早問越好

4. **P0-2** 找法學協作者確認 `h2` 釋字第 272 號
5. **P0-7** 找法學協作者拍板判決門檻的具體人數（L1 到 L4）—— 目前站上不顯示人數擋住
6. **P1-6** 確認網站版貓頭鷹短評是否為 AI 生成

### 之後

7. **[feature 040](../constitution-features/_archive/040-approval-content-version-binding.md)** 核可綁定內容版本（score 0.95，全 workflow 最高）。這是 P3-1 與下次正式同步的前置
8. **P1-8** 盤點全站無 SSOT 來源的內容 —— 建議先處理 `opinion-lazybag` 那兩個檔
9. **`docs/constitution-features/039`** 常設渲染檢查工具（機械檢查，非 AI 內容偵測）
10. **P2-10** `dangerouslySetInnerHTML` 淨化 —— **必須在 P3-1 分享試算表之前處理**
11. **P3-8** 發布前移除 `noindex`

不擋任何事：P3-9 的內容品質雜項、`vibe` 下拉選單、
文件整併第 2／4 階段、`design-assets` refit、`019` 票。

<details>
<summary>已完成項目（2026-08-31 至 2026-09-02）</summary>

- **P0-1** 修 15 筆欄位錯位（`8d3f8f9`）
- **P0-3／P0-4** 清掉 test 字串與佔位摘要（`fe04178`、`8890d8d`）
- **P0-5** 刪除 `d1` 的虛構出處（`bf491df`）
- **P1-1** 搶救內容回填試算表
- **P1-2** 短評採試算表版
- **P1-5** `site_tldr` 斷點納入 design.md
- **P2-1／P2-3** 嚴格過濾與標題解析，含在 037 內（PR #32）
- **P3-4** 拍板產線方案（design.md）
- **d8／d9 vibe** 刻意統一為 `📣 懶人入門`

</details>

---


## 進度紀錄

| 日期 | 項目 | commit |
|---|---|---|
| 2026-08-31 | 搶救 `discussions.json` 僅存於 repo 的人工內容 | `94c6356` |
| 2026-08-31 | 體檢報告與待辦清單 | `3e1126e` |
| 2026-08-31 | 修復 Track 1 的 15 筆欄位錯位 | `8d3f8f9` |
| 2026-08-31 | `chapter` 為空時不渲染標題 | `f4ae418` |
| 2026-08-31 | Vercel 環境變數停用（人工，非 commit） | — |
| 2026-08-31 | 產線設計定案 | `ead9373` |
| 2026-08-31 | 補上 d2/d4/d6 真實摘要 | `8890d8d` |
| 2026-08-31 | 移除 tldr 止血 | `d397059` |
| 2026-08-31 | 加入 noindex、受眾與緊急度修正 | `3cdb4a0` |
| 2026-08-31 | merge 進 main（fast-forward，8 commits） | — |
| 2026-08-31 | 自 `75df766` 還原被 sync 覆蓋的摘要與 tldr | `fe04178` |
| 2026-08-31 | SSOT 回填清單、session debrief | `5e6048d` |
| 2026-09-01 | push 完成、線上驗證 | `060882d` |
| 2026-09-01 | 查核 SSOT 回填進度（6/10 完成）、發現 P1-5 `site_tldr` 斷點、P2-1 有實際受害者 | `bdd0060` |
| 2026-09-01 | 回填結案（vibe 統一裁示）；`site_tldr` 納入 design.md，修掉原設計中 tldr 必填欄位的矛盾 | `862b081` |
| 2026-09-01 | 推翻「標題不得帶註解」，改由程式最長前綴比對 | `a50834a` |
| 2026-09-02 | `constitution-features` workflow refit 至 spacedock@0.28 | `1eff0e2` |
| 2026-09-02 | 034／035 兩張停滯四個月的票補回顧報告後收尾封存 | `bcb5188` |
| 2026-09-02 | 037 改寫同步程式、移除 build 中的同步 | PR #32 |
| 2026-09-02 | 解除 `npm run build` 禁令（已於 main 實測）、F3 規則寫入 design.md | `66a1ce5` |
| 2026-09-02 | 封存 `SSOT_Editor`；`.env.local` 三個網址統一指向 `SSOT_收集區` | `ea06deb` |
| 2026-09-02 | 首次正式同步並檢查渲染；新增 P0-6／P1-7／P2-10／P2-11／P3-9 | — |
| 2026-09-03 | 新增 P1-8（盤點無 SSOT 來源的內容）；修正 TODO 的表格縮排 | — |
| 2026-09-03 | 038 移除 AI 生成的跨軌道連結 | PR #34 |
| 2026-09-03 | 內容同步 25→40 筆正式上線 | PR #33 |
| 2026-09-03 | `design.md` 第七節施工項目全部結案；P1-7 隨 038 消滅 | 本次 |
| 2026-09-04 | 041 修正五份文件與實際行為不符之處，共 23 處追加補述；查核日更新為 2026-09-04 | 本次 |
| 2026-09-29 | 067 建內容查核工具（`scripts/content-audit.mjs`）；新增 P1-10；本檔 11 處已封存票的路徑改指 `_archive/` | 本次 |
| 2026-09-29 | 054 新增 P2-13（保護範圍只到第 1000 列）與 P2-14（Apps Script 沒有標題別名表），兩項原本只記在 050 票內 | 本次 |
| 2026-09-30 | 069：P3-8 加解除條件二；紀年正本移至 `docs/project/content-conventions.md`；已封存票路徑改指 `_archive/`（本檔 4 處：`040` 兩處、`050` 一處、`068` 一處） | 本次 |
