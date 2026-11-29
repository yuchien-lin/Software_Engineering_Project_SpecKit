# Tasks: 寫回 Google Sheet

**Input**: Design documents from `/specs/005-write-back-sheet/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Organization**: 依 User Story 分組，每個 Story 可獨立實作與測試。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行執行（不同檔案，無相互依賴）
- **[Story]**: 對應 spec.md 的 User Story（US1–US6）

---

## Phase 1: Setup（共用基礎設施）

**Purpose**: 新增 WriteBackQueue 與 createSheetsWriteClient，這是所有 User Story 的共同基礎。

- [x] T001 在 `src/store/writeBackQueue.js` 新增 WriteBackQueue 模組，實作 `enqueue(task): Promise`（Promise 鏈循序執行，task 失敗後佇列繼續）、`isWriting(): boolean`、`reset()`
- [x] T002 [P] 在 `src/services/sheetsService.js` 新增 `createSheetsWriteClient(keyPath)`，scope 設為 `'https://www.googleapis.com/auth/spreadsheets'`（讀寫），與現有 `createSheetsClient` 結構相同，更新 `module.exports`

**Checkpoint**: WriteBackQueue 與 createSheetsWriteClient 就緒，可開始實作各 User Story。

---

## Phase 2: Foundational（阻塞性前置作業）

**Purpose**: 新增 writeBackService（buildPayload、execute、toCellNotation），所有需要寫回的 Story 均依賴此服務。

**⚠️ CRITICAL**: Phase 1 完成後才能開始此 Phase。

- [x] T003 在 `src/services/writeBackService.js` 新增 `toCellNotation(rowIndex, columnIndex)`：兩者均為 0-based，欄號轉字母需支援 Z 之後（AA、AB…），列號加 1，range 不加工作表名稱（例如 `'D6'`）
- [x] T004 在 `src/services/writeBackService.js` 新增 `buildPayload(publishedQns)`：依 `getFinalFirst(qn).content.entries` 與 `get(qn).answerCells` 以 `subLabel` 配對，將每個小題用 `toCellNotation` 轉換成 CellWriteEntry；無第一名的題目不產生資料；回傳 `{ entries: CellWriteEntry[], writtenCount: number }`，其中 `entries` 為所有題目的 CellWriteEntry 攤平後的陣列（可直接傳給 `execute`），`writtenCount` 為有第一名的題目數（題組算一題）
- [x] T005 在 `src/services/writeBackService.js` 新增 `execute(spreadsheetId, entries, sheetsWriteClient)`：用 `withRetry` 包住 `sheetsWriteClient.spreadsheets.values.batchUpdate`，`valueInputOption: 'RAW'`，一次送出所有 CellWriteEntry；若 `entries` 為空直接 return，不呼叫 Google

- [x] T025 [P] 在 `test/writeBack.test.js` 新增 writeBackService 單元測試（直接 require，傳入假 client，不需 require.cache）：`toCellNotation(0,0)` = `'A1'`、`(0,25)` = `'Z1'`、`(0,26)` = `'AA1'`、`(5,3)` = `'D6'`；`buildPayload` 單題一筆 CellWriteEntry、題組依 subLabel 配對兩筆、無第一名的題目不產生資料且不計入 `writtenCount`；`execute` 以假 client 驗證 batchUpdate 收到 `valueInputOption:'RAW'` 與正確 `data`；`entries` 為空時 `execute` 不呼叫 batchUpdate（需 T003–T005 完成）
- [x] T030 修改 `src/services/writeBackService.js` 的 `buildPayload`：寫入文字依格式「【學號_組別】：答案」組出；學號取自 `getFinalFirst(qn).studentId`，組別取自 `getFinalFirst(qn).group`；group 為空時格式為「【學號】：答案」；判斷第一個作答格使用 `answerCells` 陣列索引 0（與 `subLabel` 配對後的 `thisEntries[0]`），其餘小題只寫答案文字
- [x] T031 [P] 修改 `test/writeBack.test.js`：既有 `buildPayload` 與 API 整合測試的測試資料補上 `group` 欄位，預期寫入值改為新格式（`'【學號_組別】：答案'`）；新增測試：題組只有第一個作答格含前綴，第二格只有答案文字；group 為空時格式為「【學號】：答案」

**Checkpoint**: writeBackService 就緒，US1 實作可開始。

---

## Phase 3: User Story 1 - 教師將第一名答案寫回學習單（Priority: P1）🎯 MVP

**Goal**: 教師按下按鈕後，所有已結算公布題目的第一名答案批次寫入 Google Sheet 對應作答格；無第一名的題目不寫入。

**Independent Test**: `node --test test/writeBack.test.js`，驗證正常寫回（單題、題組）、無第一名題目不寫入、writtenCount 正確。

- [x] T006 [US1] 在 `src/routes/writeBack.js` 新增 `POST /api/teacher/write-back` 路由：`requireTeacher` → `getWorksheetId()` 為 null 回 400 `"尚未匯入學習單"` → `WriteBackQueue.enqueue(task)` 等待 → `buildPayload(getPublished())` 取得 `{ entries, writtenCount }` → 若 entries 為空回 200 `{ok:true,writtenCount:0}`（finally 通知佇列）→ `createSheetsWriteClient(keyPath)` → `execute(spreadsheetId, entries, sheetsWriteClient)` → 200 `{ok:true, writtenCount: N}`；finally 通知佇列換下一個
- [x] T007 [US1] 在 `src/server.js` 掛載 writeBackRouter（`app.use(require('./routes/writeBack'))`）
- [x] T008 [P] [US1] 在 `public/teacher/console.html` 新增「寫回 Google Sheet」按鈕；以 `textContent` 顯示狀態訊息：按下後顯示「寫入中」並停用按鈕；成功顯示「完成，已寫入 N 題」；失敗顯示「失敗：<error>」並恢復按鈕；狀態訊息在下次按下按鈕或收到 `worksheet:imported` 事件時清除；若回應不是 JSON（例如 requireTeacher 回純文字 403）顯示「失敗：權限不足或登入已過期」，不讓頁面拋出未捕捉錯誤
- [x] T009 [P] [US1] 在 `test/writeBack.test.js` 新增整合測試（仿 `test/importClear.test.js`，以 `require.cache` 替換 sheetsService）：正常寫回 → 200 + writtenCount 正確；已公布題目全部無第一名 → 200 + writtenCount:0 且不呼叫 Google；未登入 → 403；學習單未匯入 → 400 `"尚未匯入學習單"`

**Checkpoint**: US1 完整功能可用，`npm test` 全部通過。

---

## Phase 4: User Story 3 - 無已公布題目時的提示（Priority: P2）

**Goal**: 無已公布題目時，按下按鈕顯示「沒有可寫回的題目」，不執行寫入。

**Independent Test**: `node --test test/writeBack.test.js`，驗證 `getPublished()` 為空時回 400 `"沒有可寫回的題目"`。

> 此 Story 的邏輯已在 T006 的路由中實作（`getPublished()` 為空 → 400）。本 Phase 只需補充測試。

- [x] T010 [US3] 在 `test/writeBack.test.js` 新增測試：有已匯入學習單、無已公布題目時 → 400 `{ok:false,error:"沒有可寫回的題目"}`

**Checkpoint**: US3 通過，「無題目提示」行為驗證完成。

---

## Phase 5: User Story 4 - 寫入失敗與重試（Priority: P3）

**Goal**: Google API 錯誤時顯示易懂的中文失敗原因（502），按鈕恢復可用。

**Independent Test**: `node --test test/writeBack.test.js`，驗證各 Google 錯誤碼對應的 502 訊息。

- [x] T011 [US4] 在 `src/routes/writeBack.js` 的 catch 區塊實作錯誤對應：依 `err.status ?? err.code` 判斷 → 403 `"沒有編輯權限"`、404 `"找不到學習單"`、429 `"寫入請求過於頻繁，請稍後再試"`、其他 4xx `"寫入失敗，請稍後再試"`、無 status code `"無法連線至雲端服務，請稍後再試"`；一律回 502（403 狀態碼保留給 requireTeacher，本路由不回 403）
- [x] T012 [P] [US4] 在 `test/writeBack.test.js` 新增測試：Google 403 → 502 `"沒有編輯權限"`；Google 404 → 502 `"找不到學習單"`；Google 429 → 502 `"寫入請求過於頻繁，請稍後再試"`；其他 4xx → 502 `"寫入失敗，請稍後再試"`；無 status code（重試耗盡）→ 502 `"無法連線至雲端服務，請稍後再試"`

**Checkpoint**: US4 通過，所有 Google 錯誤均回傳正確 502 訊息。

---

## Phase 6: User Story 2 - 重複寫回（冪等性）（Priority: P2）

**Goal**: 連續兩次寫回，結果與一次相同；並發請求排隊循序執行。

**Independent Test**: `node --test test/writeBack.test.js`，驗證循序排隊（兩次都成功）與 WriteBackQueue 單元測試。

- [x] T013 [US2] 在 `test/writeBack.test.js` 新增 WriteBackQueue 單元測試：單一任務立即執行；第一個任務執行中 enqueue 第二個任務 → 等待完成後才執行；第一個任務失敗 → 第二個任務仍執行；`isWriting()` 在執行中為 true；`reset()` 後 `isWriting()` 為 false
- [x] T014 [P] [US2] 在 `test/writeBack.test.js` 新增並發整合測試：同時發送兩次 `POST /api/teacher/write-back`，兩個請求最終都回 200（循序執行，不回 409）

**Checkpoint**: US2 通過，冪等性與排隊行為驗證完成。

---

## Phase 7: User Story 6 - 教師用佔位符指定作答格（Priority: P2）

**Goal**: 匯入時先尋找佔位符，有佔位符則依佔位符定位，無佔位符才用表頭定位；格式錯誤顯示原因。

**Independent Test**: `node --test test/worksheetParser.test.js`，驗證佔位符解析、表頭回歸、FR-025 錯誤。

- [x] T015 [US6] 在 `src/services/worksheetParser.js` 新增 `findPlaceholders(values)`：在原始儲存格值（尚未 expandMerges 的二維陣列）中掃描，每個值先 `.trim()` 再比對 `/^q(\d+)(?:-(\d+))?$/i`；回傳 `Map<string, { rowIndex, columnIndex }>`，key 為小寫正規化佔位符；同一 key 出現兩次拋出 `Error('學習單格式錯誤：佔位符 [q1] 重複出現')`（以實際佔位符代入）；同一題號同時有單題與小題拋出 `Error('學習單格式錯誤：第 N 題同時有單題（qN）與小題（qN-1）佔位符')`（以實際題號代入）
- [x] T016 [US6] 在 `src/services/worksheetParser.js` 新增 `parseByPlaceholders(placeholders)`：依佔位符產生 `Question[]`，`questionNumber` 為題號數字字串（如 `'1'`），`subLabel` 為 `''`（單題 `q1`）或 `'(1)'`（小題 `q1-1`）；題目依題號數字遞增排序，同一題小題依小題號遞增排序；`answerCells[].rowIndex` 和 `answerCells[].columnIndex` 均為 0-based
- [x] T026 [US6] 讀取 `src/routes/questions.js` 的匯入錯誤處理邏輯，確認 `worksheetParser` 拋出的解析錯誤訊息（如 FR-025 的「學習單格式錯誤：…」）會原樣顯示在控制台回應中；若目前的 catch 區塊對解析錯誤換成固定文字，修改為使用 `err.message`（只限解析錯誤，Google 連線錯誤的現有訊息不受影響）
- [x] T017 [US6] 修改 `src/services/worksheetParser.js` 的 `parseWorksheet`：在 `spreadsheets.values.get` 取得 values 後、`expandMerges` 之前呼叫 `findPlaceholders(values)`；有任何佔位符 → `parseByPlaceholders(placeholders)` 並直接回傳；無佔位符 → 繼續現有 `expandMerges → findHeaderRow → parseQuestions` 流程（現有行為不變）；更新 `module.exports`（新增 `findPlaceholders`、`parseByPlaceholders`）
- [x] T018 [P] [US6] 修改 `test/worksheetParser.test.js`，新增 `findPlaceholders` 測試：找到 q1/q2、找到 q1-1/q1-2、q1 重複 → throw、q1 與 q1-1 同時存在 → throw、無佔位符 → 空 Map、大小寫混用（Q1）視為 q1、前後空白去除後識別
- [x] T019 [P] [US6] 修改 `test/worksheetParser.test.js`，新增 `parseByPlaceholders` 測試：單題輸出格式（`questionNumber:'1'`、`subLabel:''`）、題組輸出格式（`subLabel:'(1)'`）、題號數字排序、小題號數字排序
- [x] T027 [P] [US6] 修改 `test/worksheetParser.test.js`，新增 `parseWorksheet` 整合測試（傳入假 sheetsClient，模擬 `spreadsheets.values.get` 與 `spreadsheets.get` 回傳）：有佔位符時回傳佔位符解析結果、不走表頭路徑；沒有佔位符時結果與原本表頭模式相同；儲存格內容為「請回答 q1」（含其他字元）不算佔位符；合併範圍只有左上角有 `q1` 時（其餘儲存格為空）只算一次
- [x] T028 [P] [US6] 在 `test/worksheetParser.test.js`（或獨立測試檔）新增匯入 API 整合測試：以 `require.cache` 替換 googleapis（或 sheetsService 的 client），讓 `spreadsheets.values.get` 回傳含兩個 `q1` 的 values，worksheetParser 執行真實邏輯拋出錯誤；測試 `POST /api/teacher/import` 的回應含「學習單格式錯誤：佔位符 [q1] 重複出現」。**不得 mock worksheetParser 或 parseWorksheet**

**Checkpoint**: US6 通過，佔位符匯入與表頭回歸均驗證完成，`npm test` 全部通過。

---

## Phase 8: User Story 5 - 重新匯入後的寫回對象（Priority: P3）

**Goal**: 重新匯入新學習單後，寫回對象自動切換為新學習單。

**Independent Test**: `node --test test/writeBack.test.js`，驗證重新匯入後 `getWorksheetId()` 更新，寫回指向新 spreadsheetId。

> 此 Story 的邏輯由既有匯入路由的 `questionsStore.setWorksheet(spreadsheetId, questions)` 自動保證（`getWorksheetId()` 永遠回傳最後一次匯入的 ID）。本 Phase 只需測試驗證。

- [x] T020 [US5] 在 `test/writeBack.test.js` 新增測試：先匯入 ws1，再匯入 ws2，呼叫 `POST /api/teacher/write-back`，確認傳給 batchUpdate 的 `spreadsheetId` 為 ws2

**Checkpoint**: US5 通過，重新匯入後寫回對象正確切換。

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: 整體驗收與品質確認

- [x] T021 執行 `npm test`，先確認既有測試數為 158；實作完成後回報「既有 158 + 新增 N = 總數」全部通過，列出指令與實際數量
- [x] T022 [P] 對照 diagrams/005/ 三張圖（component、class、sequence）與實作，確認類別名稱、方法名稱、路由名稱完全一致（Constitution 原則 1 & 6）
- [x] T023 [P] 確認所有介面文字（按鈕、狀態訊息、錯誤訊息）使用繁體中文（Constitution 原則 7）
- [x] T024 [P] 依 `specs/005-write-back-sheet/quickstart.md` 人工驗證步驟執行端對端驗收（佔位符模式與表頭模式各一次）
- [x] T029 建立 `specs/005-write-back-sheet/verification.md`，記錄：自動測試結果（指令與通過數量）；人工測試步驟與結果（照 quickstart.md 測試一佔位符、測試二表頭回歸，以及以下兩項，結果欄均留空由使用者實測後填寫，不可自行填寫通過）：(a) 寫回進行中學生端仍可正常操作（送出答案不受影響）；(b) 從按下「寫回 Google Sheet」到出現「完成」訊息的秒數（10 題以內應在 10 秒內）；發現的問題與修正；已知限制（佔位符被答案取代後再匯入題數變少；表頭定位的六項限制）

---

## Dependencies & Execution Order

### Phase 依賴

- **Phase 1（Setup）**: 無依賴，可立即開始
- **Phase 2（Foundational）**: 依賴 Phase 1
- **Phase 3（US1）**: 依賴 Phase 2 — **MVP 完成點**
- **Phase 4（US3）**: 依賴 Phase 3（路由已實作）
- **Phase 5（US4）**: 依賴 Phase 3（需修改 catch 區塊）
- **Phase 6（US2）**: 依賴 Phase 1（WriteBackQueue）
- **Phase 7（US6）**: 依賴 Phase 1，與 Phase 3–5 無相互依賴（不同檔案）
- **Phase 8（US5）**: 依賴 Phase 3（路由存在）
- **Phase 9（Polish）**: 依賴所有前置 Phase

### User Story 內部依賴

- T003 → T004 → T005（同檔案，依序）
- T025 可在 T003–T005 完成後平行於 T006–T009（不同檔案）
- T006 → T007（server.js 需 route 存在）
- T011 在 T006 之後（修改同一路由的 catch）
- T026 在 T017 之前（需先確認匯入錯誤處理）
- T015 → T016 → T017（worksheetParser 內部依序）
- T027、T028 可在 T015–T017 完成後平行（不同測試情境）

### 平行機會

- T001 與 T002（不同檔案）可平行
- T003、T004、T005 在同一檔案，需依序
- T025 與 T006–T009（不同檔案）可平行（Phase 2 完成後）
- T008、T009 與 T006、T007（不同檔案）可在 US1 內平行
- T015 → T016 → T026 → T017 在 worksheetParser.js 與 questions.js 同系列，依序執行
- T018、T019、T027、T028 可互相平行（不同測試情境，T018/T019/T027 需 T015–T017 完成）
- Phase 7（US6）可與 Phase 4、5、6 平行（不同檔案）

---

## Parallel Example: User Story 1

```
# Phase 1 內平行：
T001 src/store/writeBackQueue.js
T002 src/services/sheetsService.js（新增 createSheetsWriteClient）

# Phase 3 內，T006 & T007 完成後可平行：
T008 public/teacher/console.html
T009 test/writeBack.test.js（整合測試）
```

---

## Implementation Strategy

### MVP（只做 User Story 1）

1. 完成 Phase 1：Setup
2. 完成 Phase 2：Foundational
3. 完成 Phase 3：User Story 1
4. **停下來驗證**：`npm test` + 人工確認按鈕與 Google Sheet 寫入
5. MVP 交付

### Incremental Delivery

1. Phase 1 + 2 + 3 → US1 可用（MVP）
2. Phase 4 → 無題目提示完整
3. Phase 5 → 失敗訊息完整
4. Phase 6 → 冪等性 / 排隊驗證完整
5. Phase 7 → 佔位符匯入完整
6. Phase 8 → 重新匯入邏輯驗證完整
7. Phase 9 → 整體驗收

### Single Developer 建議順序

Phase 1 → 2 → 3 → 7（佔位符，P2 高優先）→ 4 → 5 → 6 → 8 → 9

---

## Phase 10: Convergence

- [x] T032 在 `diagrams/005/005-class.puml` 的 `Answer` 類別補上 `group : string` 欄位，並執行 plantuml 重新產生 PNG，使圖表與 `writeBackService.js:29` 使用的 `firstAnswer.group` 保持一致 per Constitution 原則 6 (partial)

---

## Notes

- `[P]` 任務 = 不同檔案、無依賴，可平行執行
- `[Story]` 標籤對應 spec.md User Story，便於追蹤
- 測試使用假環境變數（仿 `test/importClear.test.js`），不連真實 Google
- 不要 commit
- 每個 Phase 完成後以 `npm test` 確認現有測試未迴歸
