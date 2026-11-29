# 技術研究報告：搶答送出與判定

**功能**: 搶答送出與判定
**日期**: 2026-11-28
**藍圖來源**: diagrams/003/003-component.puml、diagrams/003/003-class.puml、diagrams/003/003-sequence.puml

---

## 決策 1：高精度收件時間記錄

**決策**：每筆答案到達伺服器時，同時記錄兩個時間：
- `receivedAtHr`：`process.hrtime.bigint()` 的 BigInt 值（奈秒精度，型別 bigint），用於排序比較
- `receivedAt`：`Date.now()` 的 Number 值（毫秒精度），用於顯示與記錄

**理由**：
- `process.hrtime.bigint()` 提供高解析度單調遞增時鐘，不受系統時鐘調整影響，適合同一伺服器程序內的精確排序
- `Date.now()` 提供掛鐘毫秒時間，滿足「至少精確到毫秒」的規格要求，且易於序列化與顯示
- 本子功能延遲固定為 0，故判定時間等於收件時間；`receivedAtHr` 是最精確的排序依據
- Node.js 內建 API，無需額外套件

**替代方案考量**：
- 僅使用 `Date.now()`：毫秒精度，同一毫秒內多筆答案無法區分先後，仍需流水號做決勝；採用雙重記錄更完整
- 使用第三方高精度套件：不必要，Node.js 內建已足夠

---

## 決策 2：流水號原子性（無競態條件）

**決策**：在 `src/store/serial.js` 中維護一個模組層級的 `let counter = 0`，每次呼叫 `next()` 執行 `return ++counter`。

**理由**：
- Node.js 採用單執行緒事件迴圈（Single-threaded event loop），JavaScript 程式碼不存在真正的執行緒競態條件
- `++counter` 是同步操作，兩次呼叫之間不可能有任何非同步交錯（await、I/O callback 等）插入
- 因此流水號天然唯一遞增，無需 Mutex 或原子操作原語（如 `Atomics`）
- 每次伺服器重啟從 0 重新計數；Session 內部的流水號唯一性已足夠，無需跨重啟持久化

**正式論證**：在同一 V8 執行緒中，`++counter` 的讀取-遞增-寫回三步驟不可被任何其他 JS 程式碼中斷；`async/await` 的切換點只在 `await` 關鍵字，兩次同步呼叫 `next()` 之間沒有切換點，故不會重複。

**替代方案考量**：
- 使用 `worker_threads`：本專案為單機 Node.js，不使用多執行緒，不需要
- 使用資料庫 AUTO_INCREMENT：本專案全記憶體，不需要

---

## 決策 3：學生 API 的 Session 驗證方式

**決策**：新增 `requireStudentApi` 中介層，與現有 `requireStudent` 分離。`requireStudentApi` 專用於 API 路由，Session 無效或過期時一律回傳 JSON 錯誤（不回傳頁面導向），由前端負責顯示訊息並導向登入頁。

```
// 無 Session 或 userId：{ ok: false, error: '請先登入', redirect: '/student/login' }
// Session 過期：{ ok: false, error: '登入已過期，請重新登入', redirect: '/student/login?expired=1' }
```

**理由**：
- 002 教師 API 已採用相同模式（`requireTeacher` 偵測 `/api/` 前綴後回傳 JSON）
- 搶答頁面（SPA 式前端）直接解析 JSON 錯誤後做前端導向，比後端 302 Redirect 更乾淨
- 與規格 FR-024a 一致：「回覆 JSON 錯誤由前端顯示訊息並導向學生登入頁」

**實作位置**：在 `src/middleware/accessControl.js` 新增 `requireStudentApi(req, res, next)` 函式並 export。

---

## 決策 4：Unicode Code Point 字數計算

**決策**：前後端均使用展開運算子計算 code point 數量：`[...str].length`。

**理由**：
- JavaScript 的 `str.length` 以 UTF-16 Code Unit 計算，BMP 外字元（如某些 Emoji）計為 2；`[...str].length` 使用 Unicode Code Point，每個字元計為 1，與規格「每個 code point 算 1 字」完全一致
- 此方法在純 HTML/JS 前端與 Node.js 後端均可直接使用，無需 polyfill 或套件
- 300 個中文字 = 300 code points = `[...str].length === 300`

**替代方案考量**：
- `str.normalize('NFC').length`：NFC 正規化有助於處理組合字元，但超出規格要求，且中文輸入幾乎不涉及此情形，不採用
- Intl.Segmenter：按字素分割更精細，但規格明確定義「code point」，不採用

---

## 決策 5：背景佇列（SubmitQueue）與重複送出處理

**決策**：在 `src/store/submitQueue.js` 中用陣列實作 FIFO 佇列。SubmitAPI 收到有效答案後，**直接儲存至 AnswerStore 並排入佇列，不論是否已有同學生同題的先前紀錄**，立即回覆 `RECEIVED`。QueueProcessor 以模組層級 `_processedSet: Set<"studentId:questionNumber">` 追蹤已計入排名的組合；同一組合的第一筆（serialNumber 最小）計入排名，後續重複筆存於 AnswerStore 但不計入排名。

**重複送出回應**：無論是第 1 次還是第 N 次重送，只要題目開放、格式合法，伺服器一律回覆 `result: "RECEIVED"`。學生不會看到「重複」相關訊息，自動重送機制可正常工作。

**收件時的完整流程**（in HTTP handler）：
1. `requireStudentApi`（Session 檢查）
2. `SerialGenerator.next()` → 取得 serialNumber
3. `receivedAtHr = process.hrtime.bigint()`，`receivedAt = Date.now()`
4. 檢查 `questionsStore.isQuestionOpen(questionNumber)` → 否則回 `{ ok: false, result: 'FINISHED' }`
5. 格式驗證（空白、300 字限制）→ 否則回 `{ ok: false, result: 'INVALID', reason: '...' }`
6. `answersStore.save(answer)` 並 `submitQueue.enqueue(answer)`
7. 回覆 `{ ok: true, result: 'RECEIVED' }`
8. 非同步觸發 `queueProcessor.processAll()`（`setImmediate`，避免阻塞 HTTP 回覆）

**確定最終第一名**：**教師關題路由（`PATCH .../finish`）是唯一的觸發者**。路由在呼叫 `store.updateStatus(questionNumber, 'FINISHED')` 並推送 Socket.IO 事件後，**同步**執行以下步驟：
1. 呼叫 `queueProcessor.processAll()` 處理佇列中剩餘的答案（若佇列已空則不執行任何迴圈）
2. 無論佇列是否有剩餘答案，均呼叫 `rankingModule.finalizeRanking(questionNumber)` 確定最終第一名

`finalizeRanking` 從 AnswerStore 取排名後將第一名存入 `RankingModule._finalResults`，後續子功能呼叫 `rankingModule.getFinalFirst(questionNumber)` 即可查詢（不需存取 AnswerStore）。

**為何不能只依賴學生送出時的 `processAll`**：若教師關題時佇列中無剩餘答案（所有答案已處理完畢），`processAll` 不會被觸發，`finalizeRanking` 也永遠不會執行；關題時佇列為空也必須確定第一名，故關題路由是最終觸發點。

---

## 決策 6：Socket.IO 事件名稱與推送時機（修改 002 路由）

**決策**：在 `questions.js` 的 `PATCH .../open` 與 `PATCH .../finish` 路由中，呼叫 `store.updateStatus()` 成功後，使用 `io` 推送事件給所有已連線的學生 socket：

| 動作 | 事件名稱 | Payload |
|------|----------|---------|
| 教師開題 | `question:open` | `{ questionNumber }` |
| 教師關題 | `question:finish` | `{ questionNumber }` |

- `question:open`：001 等待畫面已監聽此事件，現在補充實作（payload 由 `questionId` 改為 `questionNumber` 以與 002 store 一致）
- `question:finish`：003 新增事件，前端用於鎖定作答頁

**io 存取方式**：`questions.js` 路由需要 `io`，透過 `req.app.get('io')` 取得（在 `server.js` 中 `app.set('io', io)`），避免循環依賴。

---

## 決策 7：測試策略

**決策**：
- 所有單元測試使用 `node:test` + 假值環境變數，不連接真實 Google 服務
- `questionsStore`、`answersStore`、`serialGenerator`、`submitQueue`、`answerValidator` 各有獨立單元測試
- 壓力測試以 `node:test` 撰寫，模擬 100 位學生在 3 秒內同時透過 HTTP 路由（`POST /api/student/answers`）送出約 290 字的答案；以 `Promise.all` 並行送出、`before` 鉤子啟動伺服器（隨機埠）並讓 100 位學生各自登入取得 Session Cookie，驗證流水號不重複、無遺漏、順序正確

---

## 決策 8：外部套件清單

本子功能**不新增**任何外部套件；沿用 001、002 既有套件：

| 套件 | 版本（固定） | 用途 | 來源 | 授權 |
|------|------------|------|------|------|
| express | 4.22.3 | HTTP 伺服器與路由 | npm | MIT |
| express-session | 1.19.0 | Session 管理 | npm | MIT |
| socket.io | 4.8.1 | 即時雙向通訊 | npm | MIT |
| dotenv | 16.4.7 | 讀取 .env 環境變數 | npm | BSD-2-Clause |

**Node.js 內建模組（無需安裝）**：`node:test`（測試）、`process.hrtime.bigint()`（高精度時間）

---

## 無 NEEDS CLARIFICATION 項目

所有技術選擇均已明確，參照 spec.md 澄清紀錄（2026-11-28）與使用者輸入，無待解析的歧義。
