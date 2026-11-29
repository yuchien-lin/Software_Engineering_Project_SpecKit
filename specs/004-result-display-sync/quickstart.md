# Quickstart 驗證指南：結果顯示與即時同步

**Branch**: `004-result-display-sync` | **Date**: 2026-11-29
**藍圖來源**: diagrams/004/004-sequence.puml（五段時序）

---

## 前置條件

1. **環境變數**（`.env` 或 shell export）：

```text
TEACHER_ACCOUNT=teacher
TEACHER_PASSWORD=password123
SESSION_SECRET=test-secret-local
GOOGLE_SERVICE_ACCOUNT_KEY_PATH=./credentials/service-account.json
GOOGLE_DRIVE_FOLDER_ID=fake-folder-id
```

2. **啟動伺服器**：

```bash
npm start
```

伺服器啟動於 `http://localhost:3000`。

3. **至少匯入一份學習單**（使用現有的貼上連結匯入，或先以 `/api/teacher/import` 測試用資料）。如無 Google API，可用測試程式直接設定 store（見各測試檔的 `freshAll()`）。

---

## 場景 1：逐題開始／停止（現有功能，驗證未回歸）

1. 以教師帳號登入 `http://localhost:3000/teacher/login`
2. 進入控制台 `/teacher/console`，確認題目列表顯示
3. 點擊第 1 題「開始」→ 狀態變為「開放中」，「開始」灰色停用，「停止」可點
4. 點擊第 1 題「停止」→ 狀態變為「已結束」，「開始」「停止」均灰色停用

**預期結果**：按鈕狀態與題目狀態完全對應，無 console 錯誤。

---

## 場景 2：全部開放

1. 控制台有三題：一題「尚未開放」、一題「開放中」、一題「已結束」
2. 點擊「全部開放」→ 只有「尚未開放」那題變為「開放中」，其餘兩題不變
3. 以另一瀏覽器視窗登入學生帳號，確認 `questions.html` 題目選單即時更新

**預期結果**：`opened: 1`（或依實際 CLOSED 題目數），學生端即時看到狀態更新。

---

## 場景 3：題目詳細頁與 answers:batch

1. 至少有一題狀態為「開放中」
2. 教師在控制台點擊「查看」→ 導向 `/teacher/question/1`
3. 開啟另一個瀏覽器分頁（學生），登入後進入 `/student/answer?questionNumber=1`，送出答案
4. 在教師詳細頁觀察：**不超過 300 ms**（實作為 300 ms 計時器）後，回答列表自動更新，顯示該學生的順位、學號、組別、答案、判定時間
5. 確認「暫定第一名」標示在第 1 名旁邊
6. 教師點擊「停止」→「暫定第一名」改為「第一名」

**驗證關鍵**：另一個學生分頁 (`questions.html`) **不**收到 `answers:batch` 事件（開啟瀏覽器 DevTools Network 或 console，確認無此事件）。

---

## 場景 4：結算與學生端顯示

1. 至少兩題有學生作答
2. 教師在控制台點擊「結算」
3. 若有題目仍為「開放中」，確認系統先自動停止（狀態變「已結束」）
4. 學生 `questions.html` 畫面即時顯示每題的第一名（學號＋組別），以及自己的組別是否搶到
5. 無有效回答的題目顯示「沒有第一名」

**驗證防重複**：在結算處理期間再次點擊「結算」（或開兩個教師分頁同時按）→ 伺服器回應 `409`，按鈕顯示「結算中…」停用。

---

## 場景 5：結算後繼續開放新題（FR-014）

1. 完成場景 4（已結算）
2. 若有題目仍「尚未開放」，教師點擊「開始」或「全部開放」
3. 學生 `questions.html` 立即切換回作答狀態（顯示新開放的題目可作答）
4. 已公布的結算結果仍顯示在同一畫面
5. 教師再次點擊「結算」→ 再次結算（新題目的結果補充進來）

**預期結果**：已公布的結果不消失；`publishedResults` 累計題號。

---

## 場景 6：學生重新整理後狀態還原（FR-018 / FR-019 / FR-020）

### 6a. 學生草稿保留（FR-019）

1. 學生進入 `/student/answer?questionNumber=1`，輸入「測試答案」但**不**送出
2. 重新整理頁面（F5）
3. 確認輸入框仍顯示「測試答案」

**原理**：`answer.html` 在輸入變更時將草稿存至 `localStorage['draft:{studentId}:{qn}']`；頁面載入且題目仍 OPEN 時回填。

### 6b. 學生結算後重新整理（FR-018）

1. 完成場景 4
2. 學生重新整理 `questions.html`
3. 確認仍顯示結算結果（`publishedResults` 由 `GET /api/student/questions` 回傳）

### 6c. 教師重新整理控制台（FR-020）

1. 教師已匯入學習單，各題有不同狀態
2. 重新整理控制台頁面
3. 確認：
   - 學習單下拉選單自動選回正確的學習單（`worksheetId` 對應）
   - 各題狀態與重整前完全一致

---

## 場景 7：資訊安全驗證（FR-015 / FR-015a / FR-016）

### 7a. 題目詳細頁存取控制

1. 以學生帳號嘗試直接造訪 `http://localhost:3000/teacher/question/1`
2. 確認回應為 `403 權限不足`

### 7b. 結算前學生 API 不洩漏排名

1. 有學生送出答案，但尚未結算
2. 以另一學生帳號呼叫 `GET /api/student/questions`
3. 確認回應中**沒有** `publishedResults` 欄位
4. 確認回應中沒有其他學生的 `studentId`、`group`、答案內容或 `adjudicatedAt`

---

## 自動化測試執行

```bash
npm test
```

預期輸出：所有現有測試通過，新增測試檔案亦全部通過：
- `test/activityPhase.test.js`
- `test/settleRoute.test.js`
- `test/answersBatch.test.js`
- `test/settleSecurityLeak.test.js`

詳細測試指令與期望通過數在 `tasks.md` 完成後更新於 `verification.md`。
