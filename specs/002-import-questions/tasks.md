# Tasks: 匯入題目與題目開關

**Branch**: `002-question-import`
**Input**: Design documents from `specs/002-import-questions/`
**Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no shared dependencies)
- **[Story]**: User story label (US1–US4), matches spec.md priority order
- 無 [P] 的任務依賴同相前置任務，必須依序完成

---

## Phase 1: Setup（專案初始化）

**Purpose**: 安裝依賴、建立目錄結構、設定環境變數範例

- [x] T001 安裝 `googleapis@144.0.0` 並執行 `npm audit`，確認無高風險漏洞（`package.json`）
- [x] T002 [P] 建立 `credentials/` 目錄並新增 `.gitkeep`，將 `credentials/` 加入 `.gitignore`
- [x] T003 [P] 更新 `.env.example`，新增 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 與 `GOOGLE_DRIVE_FOLDER_ID` 兩個環境變數說明

**Checkpoint**: 依賴安裝完畢，目錄結構就緒，`.env.example` 已更新

---

## Phase 2: Foundational（基礎層，阻擋所有 User Story）

**Purpose**: 環境設定驗證、記憶體 store、服務帳戶認證，所有 User Story 均依賴此階段

⚠️ **CRITICAL**: 此階段完成前不得進行任何 User Story 實作

- [x] T004 更新 `src/config.js`：新增 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 與 `GOOGLE_DRIVE_FOLDER_ID` 的驗證；缺少任一變數則 `process.exit(1)` 並印出說明
- [x] T005 [P] 建立 `src/store/questions.js`：實作 Map 儲存，包含 `setWorksheet(worksheetId, questions)`、`getAll()`、`get(questionNumber)`、`updateStatus(questionNumber, newStatus)`、`clear()`、`hasOpenQuestion()` 等方法；狀態轉換規則：`CLOSED→OPEN` 合法、`OPEN→FINISHED` 合法、`FINISHED→OPEN` 拋出錯誤（含訊息「此題已結束，無法重新開放」）、`CLOSED→FINISHED` 拋出錯誤
- [x] T006 [P] 建立 `src/services/sheetsService.js`：以 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 讀取服務帳戶 JSON，建立 Google Auth 客戶端；匯出 `createDriveClient()` 與 `createSheetsClient()` 兩個工廠函式；不執行實際 API 呼叫（供後續注入測試）
- [x] T007 [P] 建立 `test/questionsStore.test.js`：測試 `setWorksheet`、`updateStatus` 的合法與非法轉換（至少 7 個測試：`CLOSED→OPEN` 合法、`OPEN→FINISHED` 合法、`FINISHED→OPEN` 拋出錯誤、`CLOSED→FINISHED` 拋出錯誤、`hasOpenQuestion` 正確回傳、`clear` 後 store 為空、`get` 找不到時回傳 undefined）
- [x] T007b [P] `src/store/questions.js`：新增並匯出 `isQuestionOpen(questionNumber)` 函式（回傳 `Boolean`，題目存在且 `status === 'OPEN'` 時為 `true`，否則為 `false`）；在 `test/questionsStore.test.js` 新增對應測試（題目 OPEN 時回傳 true、CLOSED/FINISHED/不存在時回傳 false）；此函式供 003-answer-submit 子功能使用（FR-009）

**Checkpoint**: Store 與 Auth 客戶端建立完畢，所有 store 測試通過

---

## Phase 3: User Story 1 — 從雲端資料夾選取學習單並匯入（Priority: P1）🎯 MVP

**Goal**: 教師進入題目管理頁面可看到資料夾清單，點選學習單後題目列表正確呈現，含作答格位置

**Independent Test**: 設定有效 `.env`，啟動伺服器，以教師身分開啟題目管理頁面，確認清單出現並可點選匯入

### 後端：學習單解析服務

- [x] T008 建立 `src/services/worksheetParser.js`：實作合併儲存格展開演算法（`expandMerges(values, merges)` → 回傳展開後的 `String[][]`，不存在的格子以 `""` 填補；存取方式一律用 `row[col] ?? ""`）
- [x] T009 `src/services/worksheetParser.js`：實作表頭偵測（`findHeaderRow(grid)` → 掃描每列找第一列含「題號」的 `headerRow` 與 `qNumCol`；找不到則拋出「找不到題號欄，請確認學習單格式正確」）；同一列找 `answerStartCol`（包含「作答」的欄）；找不到則拋出「找不到作答欄，請確認學習單格式正確」
- [x] T010 `src/services/worksheetParser.js`：實作題目分組（`parseQuestions(grid, headerRow, qNumCol, answerStartCol)` → 從 `headerRow+1` 逐列掃描；空白列（qNumCol 與作答範圍均空）直接跳過；題組小題標記以 `/^[(（]\d+[)）]$/` 比對（trim 後），作答格 = `answerStartCol+1`；單題作答格 = `answerStartCol`；回傳 `ParsedQuestion[]`，無題目時拋出「學習單中沒有任何題目」）
- [x] T011 `src/services/worksheetParser.js`：匯出主入口 `parseWorksheet({ spreadsheetId, sheetsClient })` → 依序呼叫 `spreadsheets.values.get`（取 values）、`spreadsheets.get`（取 merges）、`expandMerges`、`findHeaderRow`、`parseQuestions`；`sheetsClient` 以參數注入（測試時可傳假物件）；包含固定間隔重試邏輯：連線失敗最多重試 2 次，每次等待 2 秒（FR-015）；全部失敗後拋出「無法連線至雲端服務，請稍後再試」

### 後端：worksheetParser 測試

- [x] T012 [P] 建立 `test/worksheetParser.test.js`：
  - 表頭不在第一列時仍能正確找到 `headerRow` 與 `qNumCol`
  - 合併儲存格展開（題號跨多列、作答表頭跨兩欄、單題作答格跨兩欄）
  - 單題解析：`answerCells` 長度為 1，`columnIndex === answerStartCol`，`subLabel === ""`
  - 題組解析：`answerCells` 長度等於小題數，`columnIndex === answerStartCol + 1`，`subLabel` 正確
  - 半形 `(1)` 與全形 `（1）` 標記均識別為題組小題
  - 前後有空白的標記（如 ` (1) `）trim 後被正確識別
  - 題組小題標記所在格不計入作答格
  - 題目間的空白分隔列不產生作答格
  - 結尾空白列省略時解析結果不變
  - 列長度不一致時（單題列只到題目欄、題組列只到標記欄）仍能正確定位作答格（使用 `?? ""`）
  - 同一題號重複出現多列但無小題標記時，只計一題（依題號去重）
  - 找不到題號欄時拋出錯誤
  - 找不到作答欄時拋出錯誤
  - 學習單無任何題目時拋出錯誤

### 後端：Drive 資料夾清單服務

- [x] T013 `src/services/sheetsService.js`：新增 `listWorksheets(driveClient, folderId)` → 呼叫 `drive.files.list`，篩選 `mimeType=application/vnd.google-apps.spreadsheet`；`folderId` 為空時拋出「尚未設定雲端資料夾，請聯絡系統管理員設定環境變數」；無結果時拋出「資料夾中沒有可用的學習單」；無讀取權限（403）時拋出「無法讀取雲端資料夾，請確認服務帳戶已取得存取權限」；包含固定間隔重試（同 T011 規格）

### 後端：sheetsService 測試

- [x] T014 [P] 建立 `test/sheetsService.test.js`（以假 driveClient / sheetsClient 注入）：
  - 列出資料夾中的學習單（模擬正常回應）
  - 資料夾無學習單時拋出正確錯誤
  - 連線失敗後自動重試 2 次（每次間隔 2 秒）
  - 重試 2 次仍失敗時拋出「無法連線至雲端服務，請稍後再試」

### 後端：API 路由

- [x] T015 建立 `src/routes/questions.js`：實作 `GET /api/teacher/worksheets`（呼叫 `listWorksheets`，回傳 `{ ok, worksheets }` 或對應錯誤）；掛載 `requireTeacher` 中介層
- [x] T016 `src/routes/questions.js`：實作 `POST /api/teacher/import`（接受 `{ spreadsheetId }` 或 `{ url }`；若提供 url 則以正規式 `/spreadsheets\/d\/([a-zA-Z0-9_-]+)/` 擷取 id；`hasOpenQuestion()` 為 true 時回傳 409「有題目正在開放中，請先停止所有開放中的題目後再重新匯入」；解析成功後呼叫 `setWorksheet`；回傳 `{ ok, questions }`）
- [x] T017 [P] `src/routes/questions.js`（依賴 T005，不依賴 T015/T016）：實作 `GET /api/teacher/questions`（回傳 `{ ok, worksheetId, questions }`）
- [x] T018 `src/server.js`：掛載 `questions` 路由至 `/api/teacher`

### 前端

- [x] T019 在 `public/teacher/console.html`（或現有教師控制台頁面）新增「學習單清單」區塊：頁面載入時呼叫 `GET /api/teacher/worksheets`，將學習單名稱渲染為下拉選單；教師選擇後按「匯入」按鈕呼叫 `POST /api/teacher/import`，成功後更新題目列表區塊
- [x] T020 [P] 前端錯誤訊息顯示：所有 API 回應的 `ok: false` 均在頁面上以繁體中文顯示 `error` 欄位內容；資料夾設定未填寫時顯示對應提示

**Checkpoint**: User Story 1 完整可用：清單出現、點選、題目列表顯示，所有測試通過

---

## Phase 4: User Story 2 — 貼上學習單連結直接匯入（Priority: P2）

**Goal**: 教師貼上連結即可匯入，與 Story 1 使用相同解析流程；格式錯誤與無權限時顯示清楚錯誤

**Independent Test**: 取得可存取的學習單 URL，貼上連結觸發匯入，確認題目列表呈現

- [x] T021 在 `public/teacher/console.html` 新增連結輸入欄位（`<input>` + 「匯入」按鈕）：前端驗證輸入字串含 `spreadsheets/d/`，不符合時在前端顯示「連結格式有誤，請貼上有效的 Google Sheets 連結」，不送出請求
- [x] T022 後端 `POST /api/teacher/import`（依賴 T016）：補充 url 解析失敗（正規式無法匹配）時的 400 錯誤回應；補充無讀取權限（403）時的錯誤訊息「無法讀取學習單，請確認服務帳戶已取得試算表存取權限」

**Checkpoint**: User Story 2 完整可用：連結匯入成功，錯誤情境訊息清楚

---

## Phase 5: User Story 3 — 開啟與停止個別題目（Priority: P3）

**Goal**: 教師可針對每題個別開始/停止；已結束題目無法再次開放；操作只影響該題

**Independent Test**: 匯入含 2 題的學習單，開放第 1 題確認狀態變「開放中」，停止後確認為「已結束」，嘗試再次開放確認被拒絕

- [x] T023 `src/routes/questions.js`：實作 `PATCH /api/teacher/questions/:questionNumber/open`（呼叫 `updateStatus` 轉換至 `OPEN`；404 若找不到；409 若狀態非法；回傳 `{ ok, questionNumber, status }`）
- [x] T024 [P] `src/routes/questions.js`：實作 `PATCH /api/teacher/questions/:questionNumber/finish`（呼叫 `updateStatus` 轉換至 `FINISHED`；404 若找不到；409 若狀態非法；回傳 `{ ok, questionNumber, status }`）
- [x] T025 前端題目列表每題顯示（依賴 T019）：題號、狀態標籤（「尚未開放」/「開放中」/「已結束」）、「開始」按鈕（`CLOSED` 時可用）、「停止」按鈕（`OPEN` 時可用）；`FINISHED` 時兩個按鈕均不可用（灰色）；點選按鈕後呼叫對應 `PATCH` 端點，成功後重新渲染題目列表
- [x] T026 [P] 前端：已結束題目的「開始」按鈕呼叫 API 後若收到 409 且訊息含「已結束」，顯示「此題已結束，無法重新開放」提示

**Checkpoint**: User Story 3 完整可用：開關操作正確，狀態轉換符合規格，已結束無法重開

---

## Phase 6: User Story 4 — 權限保護（Priority: P1，與 P3 Story 並行可行）

**Goal**: 未登入或學生身分的請求一律被後端拒絕，回傳 403

**Independent Test**: 以學生或未登入身分直接呼叫 API，確認 403 回應

- [x] T027 確認 `src/routes/questions.js` 所有端點均已掛載 `requireTeacher`（來自 `src/middleware/accessControl.js`）；未登入者呼叫 API 端點時回傳 403（非頁面請求）或重新導向至登入頁（頁面請求）
- [x] T028 [P] 建立 `test/questionsAccess.test.js`（001 的 `test/accessControl.test.js` 保持不動）：測試未登入者呼叫 `GET /api/teacher/worksheets` 被拒絕（403）；學生身分呼叫 `POST /api/teacher/import` 被拒絕（403）

**Checkpoint**: 所有教師 API 端點均需有效 Session，學生與未登入者均被拒絕

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 整合驗證、細節修正、constitution 合規檢查

- [x] T029 整合測試：執行 `npm test`，確認全部測試通過；回報通過數量
- [x] T030 [P] 確認 `src/config.js` 在缺少 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 或 `GOOGLE_DRIVE_FOLDER_ID` 時正確 `process.exit(1)`；`credentials/` 已加入 `.gitignore`；`.env.example` 包含兩個新環境變數
- [x] T031 [P] 確認所有前端文字、按鈕標籤、錯誤訊息均為繁體中文（constitution 原則 7）
- [x] T032 [P] 確認所有 API 錯誤訊息不含堆疊追蹤或內部路徑（constitution 原則 2）
- [x] T033 [P] 圖表一致性驗證（constitution 原則 1）：確認 `src/` 中的類別名稱（如 `worksheetParser`、`sheetsService`、`questions`）、匯出方法名稱、API 路由路徑均與 `diagrams/002/002-class.puml`、`diagrams/002/002-component.puml`、`diagrams/002/002-sequence.puml` 命名一致；若有差異，同步更新 `.puml` 並重新產生 PNG
- [x] T034 人工驗證（使用真實學習單）：在雲端資料夾中準備至少一份單題範本與一份題組範本；啟動伺服器後分別匯入兩份學習單，核對：（1）題數是否與學習單「題號」欄不重複項目一致；（2）每題的作答格數是否符合（單題 1 格、題組依小題數）；（3）記錄從按下匯入到題目列表出現的實際耗時，確認是否在 10 秒內（SC-001）；記錄驗證結果
- [x] T035 [P] 金鑰安全確認：確認服務帳戶金鑰 JSON 已放置於 `.env` 中 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 指定的路徑；執行 `git status` 確認金鑰檔未出現在追蹤清單中（應被 `.gitignore` 排除）；若出現則立即移除並執行 `git rm --cached <path>`
- [x] T036 執行 quickstart.md 手動驗證流程（場景 A–E），記錄結果

---

## 修正：人工驗證發現（2026-11-28）

**背景**: T036 人工驗證發現兩個錯誤訊息問題（違反 FR-013）：
(1) 匯入無權限試算表顯示「無法連線至雲端服務」（應顯示 403 權限訊息）；
(2) 資料夾 ID 錯誤時也顯示「無法連線至雲端服務」（應顯示資料夾錯誤訊息）。
根因：`withRetry` 對所有錯誤（含 403/404）均重試並覆蓋原始錯誤碼。

- [x] T037 修正 `src/services/sheetsService.js`：`withRetry` 遇到 4xx 錯誤（`err.status` 或 `err.code` 為 400–499）立即拋出原始錯誤，不重試；僅對非 4xx 錯誤（如連線失敗、5xx）進行重試；`listWorksheets` 的 403 判斷改為在 catch 區塊判斷原始錯誤，增加 404 判斷，統一訊息為「無法讀取雲端資料夾，請確認資料夾 ID 正確且服務帳戶已取得存取權限」
- [x] T038 修正 `src/services/worksheetParser.js`：`parseWorksheet` 中的 `withRetry` 呼叫在拋出 403/404 時直接往上傳遞原始錯誤，不被覆蓋為「無法連線至雲端服務」（T037 修正 `withRetry` 後此處自動受益，確認行為正確即可）
- [x] T039 [P] 更新 `test/sheetsService.test.js`：補充以下測試（模擬 googleapis 真實行為，錯誤物件帶有 `code` 或 `status` 欄位）：403 時不重試且 `listWorksheets` 拋出資料夾權限訊息；404 時不重試且 `listWorksheets` 拋出資料夾錯誤訊息；網路錯誤仍重試 2 次；POST import 的 403 由路由層正確轉為 403 回應（見 T040）
- [x] T040 確認 `src/routes/questions.js`：`POST /api/teacher/import` 的 catch 以 `err.status === 403 || err.code === 403` 判斷（T037 後原始 403 可正確傳遞），回傳 403 訊息「無法讀取學習單，請確認服務帳戶已取得試算表存取權限」；`GET /api/teacher/worksheets` 的 catch 同樣以 `err.status === 403 || err.code === 403` 判斷，其餘回傳 500
- [x] T041 更新 `specs/002-import-questions/quickstart.md` 場景 E：「移除 `GOOGLE_DRIVE_FOLDER_ID` 後重啟」改為「將 `GOOGLE_DRIVE_FOLDER_ID` 改成不存在的資料夾 ID 後重啟」，預期訊息改為「無法讀取雲端資料夾，請確認資料夾 ID 正確且服務帳戶已取得存取權限」；若 HTTP 狀態碼有異動同步更新 `contracts/http-routes.md`
- [x] T042 [待人工驗證] 執行 `npm test`，確認全部測試通過；回報通過數量；完成後重新執行 quickstart.md 場景 E 人工驗證，確認兩個錯誤情境均顯示正確訊息；完成後將 T036 與 T042 標記完成

---

---

## 修正：圖表與文件一致性（人工檢查補正，2026-11-29）

**背景**: 人工檢查發現文件與程式碼實際行為不一致，需補正文件（僅改文件，不改程式與圖表）。

- [x] T043 修正 `contracts/http-routes.md`：(1) `POST /api/teacher/import` 連線失敗改為程式實際的 422；(2) `GET /api/teacher/worksheets` 刪除不會發生的 Response 403，改為說明所有錯誤一律回 500；(3) 通用錯誤的學生角色改為「403，純文字『權限不足』（非 JSON）」
- [x] T044 修正 `data-model.md`：(1) `ParsedWorksheet` 改為程式實際的 `parseWorksheet` 回傳 `ParsedQuestion[]`；(2) 空白列判斷改為程式實際的「題號欄與作答範圍第一格皆為空」
- [x] T045 修正 `spec.md` FR-009：「003-answer-submit」改為「003-buzzer-submit-judge」（兩處）
- [x] T046 更新 `verification.md` 已知限制，新增兩條：(1) `parseWorksheet` 固定讀取第一個工作表的 A～Z 欄，作答欄超過 Z 欄或題目不在第一個工作表時無法匯入；(2) 金鑰檔不存在時，錯誤訊息會在教師畫面顯示本機檔案路徑（不含金鑰內容）
- [x] T047 修正 `plan.md` 專案結構：(1) `public/teacher/[console 頁面或元件]` 改為實際的 `public/teacher/console.html`；(2) `test/` 清單補上 `test/questionsAccess.test.js`
- [x] T048 修正 `contracts/http-routes.md`：(1) `POST /api/teacher/import` Response 400 補上第二種情況（未提供 spreadsheetId 與 url 時）；(2) 通用錯誤刪除「若為頁面請求：302 → /teacher/login」，本合約端點均為 `/api/` 路徑
- [x] T049 修正 `diagrams/002/002-component.puml`：元件與連結改用程式實際名稱（`console.html`、`routes/questions.js`、`accessControl.requireTeacher`、`worksheetParser`、`sheetsService`（含 `createDriveClient`、`createSheetsClient`、`withRetry`、`listWorksheets`）、`store/questions.js`、`config.js`）
- [x] T050 修正 `diagrams/002/002-sequence.puml`：所有參與者（Participant）改用程式實際名稱（`console.html`、`routes/questions.js`、`accessControl.requireTeacher`、`worksheetParser`、`sheetsService`、`store/questions.js`）
- [x] T051 修正 `diagrams/002/002-class.puml`：補上 `routes/questions.js` 類別，列出五個路由方法，並補充與 `accessControl.requireTeacher`、`sheetsService`、`worksheetParser`、`questionsStore` 之間的呼叫關係
- [x] T052 重新執行 `java -jar plantuml.jar "./diagrams/002/*.puml"` 產生三張 PNG（002-component.png、002-sequence.png、002-class.png），確認輸出正確
- [x] T053 修正 `diagrams/002/002-class.puml`：questionsRoutes → sheetsService 的關係標籤「createClient」改為程式實際的「createDriveClient / createSheetsClient」
- [x] T054 修正 `diagrams/002/002-sequence.puml`：(1) `GET /api/teacher/worksheets` 流程在 `listWorksheets` 前補上 `API -> GSheets : createDriveClient(config.googleKeyPath)`；(2) `POST /api/teacher/import`（下拉匯入與連結匯入兩處）在 `parseWorksheet` 前補上 `API -> GSheets : createSheetsClient(config.googleKeyPath)`
- [x] T055 修正 `diagrams/002/002-sequence.puml`：Parser → GSheets 的呼叫改為程式實際的 `withRetry(sheetsClient.spreadsheets.values.get)` 與 `withRetry(sheetsClient.spreadsheets.get)`（取 merges）
- [x] T056 修正 `diagrams/002/002-component.puml`：worksheetParser → sheetsService 的連結標籤改為程式實際的 `withRetry(sheetsClient.spreadsheets.values.get)\nwithRetry(sheetsClient.spreadsheets.get)`

---

## Dependencies & Execution Order

### Phase 依賴

- **Phase 1 (Setup)**: 無依賴，立即可開始
- **Phase 2 (Foundational)**: 依賴 Phase 1 完成 — 阻擋所有 User Story
- **Phase 3 (US1)**: 依賴 Phase 2 完成
- **Phase 4 (US2)**: 依賴 Phase 3（`POST /api/teacher/import` 已實作）
- **Phase 5 (US3)**: 依賴 Phase 2（store 與基礎路由），可與 Phase 3 並行開始
- **Phase 6 (US4)**: 依賴 Phase 2（`requireTeacher` 已存在於 001），可與 Phase 3 並行
- **Phase 7 (Polish)**: 依賴所有 User Story Phase 完成

### User Story 內部依賴

- T008 → T009 → T010 → T011（解析服務依序建構）
- T011 → T015、T016（路由依賴 parser 與 sheetsService）
- T005 → T017（`GET /api/teacher/questions` 只讀 store，不依賴 T015/T016，可與 T015 並行）
- T015 → T018 → T019（掛載後前端才能呼叫清單）
- T019 → T025（前端題目列表按鈕需要題目清單已渲染）
- T023、T024（開關路由）依賴 T005（store 狀態機）

### Parallel Opportunities

- Phase 1 中 T002、T003 可並行
- Phase 2 中 T005、T006、T007 可並行
- Phase 3 中 T012、T014 可在 T008–T011 完成後並行
- Phase 4 中 T021、T022 可並行
- Phase 5 中 T023、T024、T026 可並行
- Phase 6 中 T027、T028 可並行

---

## Parallel Example: User Story 1

```
# Phase 2 完成後，同時啟動：
Task T005: 建立 src/store/questions.js
Task T006: 建立 src/services/sheetsService.js（Auth 客戶端）
Task T007: 建立 test/questionsStore.test.js

# T008 完成後，同時啟動：
Task T009: findHeaderRow
Task（後續）T012: test/worksheetParser.test.js（準備假資料）
Task T014: test/sheetsService.test.js
```

---

## Implementation Strategy

### MVP（User Story 1 Only）

1. 完成 Phase 1（Setup）
2. 完成 Phase 2（Foundational） — **必要，阻擋後續**
3. 完成 Phase 3（US1）
4. **停下驗證**：執行 `npm test`，手動測試資料夾清單與匯入
5. 可部署展示

### 完整交付

1. Phase 1 + 2 → 基礎就緒
2. Phase 3 → MVP（US1，最高價值）
3. Phase 4 → US2（貼上連結，彈性路徑）
4. Phase 5 + 6 → US3 + US4（開關操作 + 權限保護）
5. Phase 7 → 整合驗證

---

## Notes

- 測試不連線真實 Google 服務：`sheetsClient` 與 `driveClient` 以假物件注入
- `googleapis@144.0.0` 版本固定，Apache-2.0 授權
- 所有 API 端點均需 `requireTeacher`（来自 001 `accessControl.js`）
- 合併儲存格展開後才可進行解析，不可在未展開的原始陣列上解析
- `row[col] ?? ""` 存取格子，不可直接用索引（Google 省略列尾空白格）
