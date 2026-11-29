# Tasks: 搶答送出與判定

**Input**: Design documents from `/specs/003-buzzer-submit-judge/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Organization**: 任務依使用者故事分群，每個故事可獨立實作與測試。

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: 可平行執行（不同檔案且無未完成相依）
- **[Story]**: 對應 spec.md 的使用者故事（US1–US6）
- 每個任務均包含完整檔案路徑

---

## Phase 1: Setup（前置基礎修改）

**Purpose**: 修改既有檔案，建立 API Session 驗證與 Socket.IO 路由存取；是所有後續 API 路由與推播的前提。

**⚠️ CRITICAL**: Phase 2 以後的 API 路由均依賴 `requireStudentApi`；Socket.IO 推播依賴 `app.set('io', io)`。

- [x] T001 在 `src/middleware/accessControl.js` 新增 `requireStudentApi` 中介軟體：無 Session → `401 { ok: false, error: '請先登入', redirect: '/student/login' }`；Session 過期 → `401 { ok: false, error: '登入已過期，請重新登入', redirect: '/student/login?expired=1' }`；Session 有效 → `next()`（參考同檔案現有 `requireStudent` 實作模式）
- [x] T002 在 `src/server.js` 的 Socket.IO 初始化後新增 `app.set('io', io)`，使路由可透過 `req.app.get('io')` 取得 `io` 實例（避免 require 循環依賴）

**Checkpoint**: `requireStudentApi` 與 `io` 存取就緒，後續 Phase 可開始。

---

## Phase 2: Foundational（後端核心 Store 模組）

**Purpose**: 建立所有後端記憶體模組；US3 與 US6 均依賴這些模組，必須先完成。

**⚠️ CRITICAL**: 所有後端路由（US2 GET、US3 POST）及測試（US6）均依賴此 Phase 完成。

- [x] T003 [P] 建立 `src/store/serial.js`：模組層級 `let counter = 0`；`next()` 回傳 `++counter`（同步原子操作，Node.js 單執行緒保證無競態）；`reset()` 測試專用，將 counter 歸零
- [x] T004 [P] 建立 `src/services/answerValidator.js`：匯出 `validate(entries)` 函式；驗證每個 `entry.text`：(1) `entry.text.trim().length > 0`（非空白）；(2) `[...entry.text].length <= 300`（Unicode code point 計數，不可用 `str.length`）；驗證失敗回傳 `{ ok: false, reason: '...' }`
- [x] T005 [P] 建立 `src/store/answers.js`：`Map<questionNumber, Answer[]>` 記憶體儲存；實作 `save(answer)`（answer 初始含 `isDuplicate: false`）、`findFirst(questionNumber, studentId): Answer|null`（回傳第一筆 `isDuplicate === false` 的答案）、`getRanking(questionNumber): Answer[]`（僅回傳 `isDuplicate === false` 的答案，依 `adjudicatedAt` 升冪，相同時 `serialNumber` 升冪）、`getAllByQuestion(questionNumber, { excludeDuplicates?: boolean }): Answer[]`（`excludeDuplicates: true` 時過濾 `isDuplicate === true` 的筆）
- [x] T006 建立 `src/store/ranking.js`：`Map<questionNumber, Answer>` 的 `_finalResults`；`getProvisionalFirst(questionNumber)` 呼叫 `answersStore.getRanking()` 取第一筆（即時計算，不快取）；`updateProvisionalRanking(questionNumber)` 為空函式（QueueProcessor 在每次處理非重複筆後呼叫，暫定第一名實際上由 `getProvisionalFirst()` 呼叫 `getRanking()` 即時計算，不需額外狀態）；`finalizeRanking(questionNumber)` 從 `answersStore.getRanking()` 取第一名存入 `_finalResults`（無任何答案時 `_finalResults` 設 `null`，不拋出例外）；`getFinalFirst(questionNumber)` 供後續子功能查詢（回傳 `studentId` 與 `group`，尚未確定時回傳 `null`）
- [x] T007 建立 `src/store/submitQueue.js`：`SubmitQueue`（模組層級 `queue: Answer[]`，`enqueue(answer)`，`dequeueAll(): Answer[]`）與 `QueueProcessor`（`_processedSet: Set<string>`，key 格式 `"studentId:questionNumber"`；`processAll()` 依 `serialNumber` 順序處理：已存在於 `_processedSet` → 設 `answer.isDuplicate = true`、不計入排名；未存在 → 加入 `_processedSet`、設 `answer.adjudicatedAt = answer.receivedAtHr + 0n`、呼叫 `rankingModule.updateProvisionalRanking()`）

**Checkpoint**: 所有後端 Store 模組就緒，US2 GET API 與 US3 POST API 可開始實作。

---

## Phase 3: User Story 1 - 學生自動跳轉至題目選單 (Priority: P1) 🎯 MVP

**Goal**: 教師開題後，等待畫面的學生自動切換至題目選單頁，不需學生操作。

**Independent Test**: 在 `/student/waiting` 頁開啟瀏覽器，觸發 PATCH `.../open`，確認頁面在 2 秒內自動跳轉至 `/student/questions`。

- [x] T008 [US1] 修改 `src/routes/questions.js` 的 `PATCH .../open` 路由：`store.updateStatus()` 成功後新增 `const io = req.app.get('io'); if (io) io.emit('question:open', { questionNumber: req.params.questionNumber })`（`if (io)` 防呆確保 002 原有測試無 io 設定時不出錯）
- [x] T009 [US1] 修改 `public/student/waiting.html`：(1) 頁面載入後立即呼叫 `GET /api/student/questions`，若收到 401 則依 `response.redirect` 導向登入頁（與 001 requireStudent 行為一致）；若任一題目 `status` 為 `OPEN` 或 `FINISHED`（即教師已開放過題目），立即導向 `/student/questions`，避免晚登入的學生卡在等待畫面；(2) 否則監聽 `socket.on('question:open', () => { window.location.href = '/student/questions'; })`（001 已連線）

**Checkpoint**: US1 完整可驗證——等待畫面收到 question:open 後自動跳轉。

---

## Phase 4: User Story 2 - 題目選單頁 (Priority: P1)

**Goal**: 學生在題目選單頁看到所有題目的狀態按鈕，只有「可作答」的題目可點進去。

**Independent Test**: 建立多個不同狀態的題目後，載入 `/student/questions`，確認各狀態按鈕顯示與可點性符合規格。

- [x] T010 [P] [US2] 在 `src/routes/student.js` 新增 `GET /api/student/questions` 路由：套用 `requireStudentApi`；呼叫 `questionsStore.getAll()` 取所有題目；逐題呼叫 `answersStore.findFirst(questionNumber, studentId)` 判斷 `studentStatus`（有答案 → `SUBMITTED`，否則 → `NOT_ANSWERED`）；回傳 `{ ok: true, questions: [{ questionNumber, status, answerCells, studentStatus }] }`（answerCells 為 `{ subLabel: string }[]`，只回傳 `subLabel`，不回傳 `rowIndex`/`columnIndex`）
- [x] T011 [P] [US2] 建立 `public/student/questions.html`：進入或重整時呼叫 `GET /api/student/questions`；依 `status` + `studentStatus` 組合顯示按鈕標籤（`CLOSED` → 尚未開放；`OPEN` + `NOT_ANSWERED` → 可作答；`SUBMITTED` → 已送出；`FINISHED` → 已截止）；僅「可作答」按鈕可點擊，點擊後導向 `/student/answer?questionNumber=N`；監聽 `question:open`（更新對應按鈕為「可作答」，僅當 `NOT_ANSWERED` 時）；**不在此處加入 `question:finish` 監聽器**（由 T017 在 US5 Phase 實作，避免重複）

**Checkpoint**: US2 獨立可驗證——題目選單顯示正確狀態，可作答題目可進入作答頁。

---

## Phase 5: User Story 3 - 作答頁填寫送出 (Priority: P1)

**Goal**: 學生在作答頁填妥答案並點擊「搶答！」，伺服器收件回覆，前端顯示對應狀態。

**Independent Test**: 對單題與題組分別測試：前端空白驗證、300 字限制、送出後鎖定、收到 RECEIVED/FINISHED/INVALID 各顯示正確文字。

- [x] T012 [P] [US3] 在 `src/routes/student.js` 新增 `POST /api/student/answers` 路由：(1) `requireStudentApi`；(2) `SerialGenerator.next()` 取流水號；(3) `receivedAtHr = process.hrtime.bigint()`，`receivedAt = Date.now()`；(4) `questionsStore.isQuestionOpen()` → 否則回 `{ ok: false, result: 'FINISHED' }`；(5) `answerValidator.validate(entries)` → 否則回 `{ ok: false, result: 'INVALID', reason }`（不存入 AnswerStore）；(6) 從 `questionsStore` 補入每個 entry 的 `subLabel`；(7) `answersStore.save(answer)`（`isDuplicate: false`）；(8) `submitQueue.enqueue(answer)`；(9) 回 `{ ok: true, result: 'RECEIVED' }`；(10) `setImmediate(() => queueProcessor.processAll())`
- [x] T013 [P] [US3] 建立 `public/student/answer.html`：(1) 進入時解析 `?questionNumber=N`，呼叫 `GET /api/student/questions` 取該題資訊，並依 `studentStatus` + `status` 決定初始畫面：`studentStatus === 'SUBMITTED'` → 顯示「已送出」不可再送（FR-013a case 1）；`status === 'FINISHED'` → 顯示「已截止」（FR-013a case 3）；`status === 'OPEN'` + `NOT_ANSWERED` → 顯示作答頁，學生需重新輸入（尚未送出的草稿答案恢復屬子功能 004 的範圍，003 不實作此功能）（FR-013a case 2）；(2) 依 `answerCells` 長度建立輸入框，以 `subLabel` 標示（`""` 無標示，`"(1)"` 等有標示）；僅顯示題號，不顯示題目敘述（FR-005）；(3) **MUST NOT** 監聽 `question:open`（避免打斷正在作答的學生，FR-003）；(4) 點擊「搶答！」：前端驗證所有 `entry.text.trim() !== ''` 且 `[...entry.text].length ≤ 300`，失敗顯示繁體中文錯誤（FR-008、FR-008a）；通過則立即鎖定所有輸入框與按鈕並顯示「傳送中」（< 100ms，SC-003）；依 `response.result` 決定顯示：`'RECEIVED'` → 顯示「已送出」；`'FINISHED'` → 顯示「已截止」；`'INVALID'` → 顯示「未計入：[reason]」，不開放重新作答（FR-012）

**Checkpoint**: US3 獨立可驗證——完整送出流程正常，伺服器回覆顯示正確狀態。

---

## Phase 6: User Story 5 - 作答中教師停止題目 (Priority: P1)

**Goal**: 教師停止題目時，作答頁即時顯示「已截止」並鎖定，題目選單頁按鈕狀態更新，後端確定最終第一名。

**Independent Test**: 在作答頁尚未送出時觸發 PATCH `.../finish`，確認作答頁立即鎖定、題目選單按鈕更新為「已截止」、`rankingModule.getFinalFirst()` 回傳正確結果。

- [x] T015 [P] [US5] 修改 `src/routes/questions.js` 的 `PATCH .../finish` 路由：`store.updateStatus(questionNumber, 'FINISHED')` 後同步執行：(1) `const io = req.app.get('io'); if (io) io.emit('question:finish', { questionNumber })`（`if (io)` 防呆確保 002 原有測試無 io 設定時不出錯）；(2) `queueProcessor.processAll()`（排空佇列剩餘答案，佇列已空則跳過）；(3) `rankingModule.finalizeRanking(questionNumber)`（無論佇列是否有剩餘均執行，FR-021）
- [x] T016 [P] [US5] 在 `public/student/answer.html` 新增 Socket.IO 事件監聽：`socket.on('question:finish', ({ questionNumber }) => { if (questionNumber === currentQuestionNumber && !submitted) { 顯示「已截止」; 鎖定所有輸入框與「搶答！」按鈕 } })`（FR-027）；answer.html **MUST NOT** 監聽 `question:open`（已在 T013 以設計決策記錄，避免打斷作答，FR-003）
- [x] T017 [P] [US5] 在 `public/student/questions.html` 新增 `question:finish` 監聽器（T011 未包含此監聽器）：收到事件後將對應按鈕文字改為「已截止」並設 `disabled = true`

**Checkpoint**: US5 完整可驗證——教師停止後 3 個畫面均即時反應，第一名已確定。

---

## Phase 7: User Story 4 - 答案自動重送機制 (Priority: P2)

**Goal**: 送出後若未收到回覆，系統每 3 秒自動重送，最多 3 次；逾時後顯示錯誤訊息並保留輸入內容。

**Independent Test**: 模擬網路逾時，確認前端每隔 3 秒重送（共 3 次），第 3 次仍失敗後顯示「連線中斷，請重新整理頁面」且輸入框內容保留（FR-013）。

- [x] T014 [US4] 在 `public/student/answer.html` 新增重送邏輯：送出後若 3 秒內未收到回覆，自動重送相同答案（同一學生、同一題）；重送間隔 3 秒，最多 3 次；第 3 次仍無回覆則顯示「連線中斷，請重新整理頁面」；保留 `<input>` 中的答案文字不清空（FR-013）；頁面重整後不自動重送，改依 `GET /api/student/questions` 狀態恢復顯示（FR-013a）

**Checkpoint**: US4 獨立可驗證——逾時自動重送 3 次，之後顯示斷線提示且答案保留。

---

## Phase 8: User Story 6 - 後端測試（流水號、佇列、排名、壓力測試）(Priority: P1)

**Goal**: 以自動化測試驗證流水號唯一性、去重邏輯、端對端收件流程，以及 100 位學生 3 秒內送出的壓力測試。

**Independent Test**: `node --test test/*.test.js` 全部通過，stress.test.js 確認流水號 1–100 無重複、無遺漏（SC-002）。

- [x] T018 [P] [US6] 建立 `test/serial.test.js`：測試 `next()` 連續呼叫 100 次回傳 1–100（無跳號）；測試每個值唯一；測試 `reset()` 後 `next()` 回傳 1
- [x] T019 [P] [US6] 建立 `test/answerValidator.test.js`：測試空白 text 被拒絕（`trim()` 後長度 0）；測試全空白字元被拒絕；測試 300 個 Unicode code point 通過；測試 301 個 Unicode code point 被拒絕；測試中文字每個算 1（`[...'一二三'].length === 3`）；環境變數使用假值，不連接 Google 服務
- [x] T020 [P] [US6] 建立 `test/answersStore.test.js`：測試 `save` 後 `findFirst` 回傳第一筆；測試 `getRanking` 依 `adjudicatedAt` 升冪排序，同值時 `serialNumber` 升冪；測試 `isDuplicate = true` 的答案不出現在 `getRanking` 結果；測試 `getAllByQuestion({ excludeDuplicates: true })` 排除重複筆
- [x] T021 [P] [US6] 建立 `test/submitQueue.test.js`：測試 `enqueue`/`dequeueAll` FIFO 順序；測試 `processAll` 第一次出現的 `studentId:questionNumber` 組合不標記 `isDuplicate`；測試第二次相同組合標記 `answer.isDuplicate = true` 且不加入排名；測試 `adjudicatedAt === receivedAtHr + 0n`
- [x] T022 [P] [US6] 建立 `test/submitApi.test.js`：以 session mock（假 `studentId`、假 `group`）模擬端對端收件流程；測試題目開放中：回 `{ ok: true, result: 'RECEIVED' }`；測試題目已截止：回 `{ ok: false, result: 'FINISHED' }`；測試格式錯誤（空白、超 300 字）：回 `{ ok: false, result: 'INVALID', reason }`；測試 Session 過期：回 401 JSON；環境變數使用假值
- [x] T023 [P] [US6] 建立 `test/stress.test.js`：在測試中啟動伺服器（port 0 隨機埠），先讓 100 位不同學號的學生各自透過 `POST /api/student/login` 取得 Session Cookie，接著以 `Promise.all` 同時透過 `POST /api/student/answers` 送出約 290 個 Unicode 字元的答案；驗證 100 筆全部回覆 RECEIVED、從第一筆到全部收到回覆在 3 秒內、關題處理佇列後流水號 1–100 無遺漏無重複依遞增排列（SC-002，FR-026）；環境變數使用假值，不連接 Google 服務；測試結束後關閉伺服器（T039 改寫後的正確描述）
- [x] T026 [P] [US6] 建立 `test/rankingModule.test.js`：測試呼叫 `updateProvisionalRanking(questionNumber)`（空函式）後，`getProvisionalFirst()` 即時計算出正確的暫定第一名；測試 `getProvisionalFirst()` 在加入非重複筆後回傳正確結果；測試 `finalizeRanking(questionNumber)` 後 `getFinalFirst(questionNumber)` 回傳正確 `studentId` 與 `group`；測試佇列為空（無任何答案）時 `finalizeRanking()` 不拋出例外且 `getFinalFirst()` 回傳 `null`；環境變數使用假值

**Checkpoint**: US6 完整可驗證——所有測試 PASS，壓力測試流水號驗證通過。

---

## Final Phase: 整合驗收

**Purpose**: 人工走過快速驗證指南，確認完整功能鏈路正確。

- [x] T024 執行完整測試套件：`npm test`（確認 package.json 的 test 指令含所有測試檔）；**003 新增測試**（T018–T023、T026、T030）全部 PASS；**同時確認 001、002 原有測試仍通過**（T008/T015 已以 `if (io)` 防呆，002 無 io 設定時開關題路由不出錯）；回報各測試 PASS/FAIL 結果（Constitution 原則 5）
- [x] T025 依 `specs/003-buzzer-submit-judge/quickstart.md` 人工走過以下情境並確認所有預期結果正確：情境 A（自動跳轉，**計時確認 2 秒內完成**，SC-001）；情境 B（單題送出）；情境 C（題組 + 300 字驗證）；情境 D（關題鎖定）；情境 E（自動重送）；情境 F（重整恢復）；情境 G（Session 過期）；情境 H（重複送出只採第一筆）；情境 I（同組兩人各自送出）；情境 K（壓力測試）；**額外驗證**：學生正在作答頁時教師開放新題目，確認作答頁不跳轉不打斷（FR-003）；**走查結果**：人工走查已完成，全數通過；情境 E 分為 E-1（伺服器無回應）與 E-2（離線）皆通過；情境 G 以暫時縮短 Session 為 2 分鐘測試，通過；情境 H、I 畫面看不到第一名（屬 004），以整合測試 T030 驗證
- [x] T027 [P] implement 完成後，逐一比對 `diagrams/003/003-class.puml`、`diagrams/003/003-sequence.puml`、`diagrams/003/003-component.puml` 中的方法名稱、參數、欄位名稱與實際程式碼是否一致；若有不符則更新對應 `.puml` 並重新產生 PNG（Constitution 原則 1）

---

## 修正：人工驗證發現

**原因**: 人工驗證發現 `/student/questions` 回應 `Cannot GET`，缺少頁面路由（同 001 的 `/teacher/login` 模式）。

- [x] T028 在 `src/routes/student.js` 新增頁面路由：`GET /student/questions` 套用 `requireStudent` 後回傳 `public/student/questions.html`；`GET /student/answer` 套用 `requireStudent` 後回傳 `public/student/answer.html`（answer.html 由 Phase 5 T013 建立，路由先行加入）；同步建立最簡 `public/student/answer.html` 佔位檔供路由測試使用，T013 實作時會取代此檔
- [x] T029 在 `test/pages.test.js` 補測試：`GET /student/questions` 無 Session → 302 導向 `/student/login`；`GET /student/questions` 有學生 Session → 200 text/html；`GET /student/answer` 無 Session → 302 導向 `/student/login`；`GET /student/answer` 有學生 Session → 200 text/html

---

## 修正：人工驗證補充整合測試

**原因**: 人工驗證無法直接看到第一名畫面（屬於 004），需以自動化整合測試驗證排名判定邏輯。

- [x] T030 [US6] 建立 `test/rankingIntegration.test.js`：(a) 三位學生依序送出、關題後 `getFinalFirst` 為最先送出者的 studentId 與 group；(b) 同一學生送出兩次只採第一筆（isDuplicate 去重）；(c) 同組兩位學生各自送出、第一名的 group 正確；(d) 關題時佇列已空仍能確定第一名（不拋出例外且 getFinalFirst 有值）

---

## 修正：重送失敗時作答區被替換

**原因**: 人工驗證發現網路離線時按「搶答！」，「連線中斷，請重新整理頁面」訊息呼叫 `showStatus()` 覆蓋整個 `form-area`，導致輸入框與答案消失，違反 FR-013。

- [x] T031 修正 `public/student/answer.html`：「連線中斷，請重新整理頁面」以額外區塊顯示，不替換作答區，確保輸入框與答案內容保留在畫面上（FR-013）；「傳送中…」與重試訊息同樣以額外區塊顯示；「已送出」「已截止」「未計入」等最終狀態仍可替換作答區（此時答案已無需保留）

---

## 修正：重送間隔

**原因**: 人工驗證發現重送間隔不符 spec FR-013。伺服器無回應時，請求逾時 3 秒後 `.catch()` 再等 3 秒，實際間隔 6 秒；網路立刻中斷時，`.catch()` 等 3 秒，間隔才正確。應改為每次送出起算滿 3 秒就重送，不論是逾時還是立刻失敗，間隔均為 3 秒。

- [x] T032 修正 `public/student/answer.html` `sendWithRetry`：在函式起始記錄 `const startTime = Date.now()`，於 `.catch()` 中計算 `const delay = Math.max(0, TIMEOUT_MS - (Date.now() - startTime))`，以 `delay` 取代原本固定的 `TIMEOUT_MS` 作為 `setTimeout` 延遲，確保每次重送間隔恰好 3 秒（逾時立刻重送、立刻失敗等候剩餘時間）；不影響 T031 的 `showOverlay`/`showStatus` 行為、`question:finish` 處理、已送出/已截止/未計入顯示（FR-013）

---

## 修正：Session 過期通知

**原因**: 人工驗證發現 Session 過期後，學生作答頁與教師控制台不會自動顯示「登入已過期」並導向登入頁，不符 FR-015。
- 學生端：換頁時舊 socket 較晚斷線，斷線處理執行 `socketsStore.del(studentId)` 刪掉新頁面的 socket 紀錄，導致過期掃描找不到學生、收不到 `session:expired`。
- 教師端：控制台各 API 呼叫收到 403 + 過期錯誤時只顯示在畫面上，不自動導向登入頁。

- [x] T033 修正 `src/server.js` Socket.IO 斷線處理：`disconnect` 回呼中，`connectionStatus` 改為 `'offline'` 與 `socketsStore.del(studentId)` 均需先確認 `socketsStore.get(studentId) === socket`（同一個 socket 實例）再執行，避免換頁時舊 socket 斷線覆蓋新頁面的 socket 紀錄（此修正無法以現有 node:test 框架自動測試，僅人工驗證）
- [x] T034 修正 `public/teacher/console.html`：(1) 新增輔助函式 `redirectIfExpired(status, data)`，當 `status === 403` 且 `data.error` 含「過期」時導向 `/teacher/login?expired=1` 並回傳 `true`；(2) 所有 API 呼叫（`loadQuestions`、`loadWorksheets`、`patchQuestion`、`importWorksheet`、連結匯入）在解析 JSON 後立即呼叫 `redirectIfExpired`，若回傳 `true` 則 `return`；(3) 頁面載入後以 `setInterval` 每 60 秒呼叫 `GET /api/teacher/questions`，若觸發過期條件則 `redirectIfExpired` 自動導向（此修正為前端行為，僅人工驗證）
- [x] T035 修正 `public/student/waiting.html`、`public/student/questions.html`、`public/student/answer.html`：移除 `session:expired` 事件處理中的 `alert()`，改為直接執行 `location.href = '/student/login?expired=1'`（登入頁已依 `?expired=1` 顯示「登入已過期，請重新登入」，不需額外 alert）；`session:kicked` 的 `alert` 保留不改（FR-014）

---

## 修正：文件與程式一致性（人工檢查補正）

**原因**: 人工檢查發現多處文件說明與程式實際行為不符。

- [x] T036 修正以下文件（僅改文件，不改程式與圖表）：(1) `data-model.md`：RankingModule 補上 `updateProvisionalRanking(questionNumber): void`（空函式，QueueProcessor 呼叫，暫定第一名由 `getProvisionalFirst()` 即時計算）；`SubmitQueue.getPendingCount()` 說明改為「目前未被呼叫」；(2) `contracts/http-routes.md`：學生頁面路由改為程式實際做法（`src/routes/student.js` 提供並套用 `requireStudent`）；(3) `contracts/socketio-events.md`：`question:open` 作答頁行為改為「不監聽，不打斷」；`question:finish` 傳送中行為改為實際行為（尚未收到伺服器回覆時先顯示「已截止」，之後收到回覆再依回覆顯示）；`session:expired` 改為直接導向不使用 alert；(4) `quickstart.md`：情境 E-2 預期結果更新；「人工驗證排序一致性」更新為以整合測試驗證；(5) `plan.md`：test/ 清單補 `rankingModule.test.js` 與 `rankingIntegration.test.js`；(6) `research.md`：決策 7 `inputValidator` 改為 `answerValidator`；決策 1 標題刪除「（F-09）」
- [x] T037 補正以下文件（僅改文件，不改程式與圖表）：(1) `contracts/socketio-events.md`：「沿用事件」標題改為「沿用事件（001 已定義，003 修正前端處理與斷線條件）」；`disconnect` 列說明改為：學生關閉分頁或換頁；只有 `socketsStore` 中記錄的仍是此 socket 時，才更新 `connectionStatus = 'offline'` 並刪除紀錄（T033）；(2) `tasks.md` T026：「測試 `updateProvisionalRanking(questionNumber)` 在每次加入非重複筆後更新暫定第一名」改為「測試呼叫 `updateProvisionalRanking(questionNumber)`（空函式）後，`getProvisionalFirst()` 即時計算出正確的暫定第一名」；(3) `tasks.md` T025：打勾並補上走查結果備注
- [x] T038 補正以下文件（僅改文件，不改程式與圖表）：(1) `spec.md` Key Entities：Question 刪除「開始時間、停止時間」（程式未記錄）；Answer 的判定結果改為「只儲存已送出（RECEIVED）的答案；已截止與無效直接回覆，不儲存」；(2) `data-model.md` Answer 的 `result` 欄位說明補上：AnswerStore 只會存入 `'RECEIVED'`；`'FINISHED'` 與 `'INVALID'` 只作為回覆，不存入；(3) `quickstart.md` 情境 H、I 開頭各補一行：AnswerStore 內容與 `getFinalFirst()` 結果無法從畫面觀察，以整合測試 `test/rankingIntegration.test.js`（T030）驗證；畫面確認待 004 完成後補做；(4) `plan.md`「修改原始碼」清單補上 T033–T035 修改的檔案

## 修正：壓力測試改經 HTTP 路由

**原因**: 人工檢查發現 `test/stress.test.js` 直接呼叫 store 模組，未經 HTTP 路由，與 spec FR-026、research.md 決策 7、quickstart.md 情境 K、tasks.md T023 描述不符。

- [x] T039 改寫 `test/stress.test.js`：在測試中啟動伺服器（port 0 隨機埠）；以 Promise.all 讓 100 位不同學號的學生先各自透過 `POST /api/student/login` 取得 Session Cookie，接著同時透過 `POST /api/student/answers` 送出約 290 個 Unicode 字元的答案；驗證：100 筆全部回覆 RECEIVED、從第一筆送出到全部收到回覆在 3 秒內、關題處理佇列後流水號 1–100 無遺漏無重複依遞增排列；測試結束後關閉伺服器；同步更新 spec.md FR-026、research.md 決策 7、quickstart.md 情境 K、tasks.md T023 說明
- [x] T040 在 `test/stress.test.js` 補上兩項順序驗證（原有驗證保留）：(1) `answersStore.getAllByQuestion('Q1', {})` 不排序直接取出時，流水號已依 1 到 100 遞增（Node.js 單執行緒保證插入順序 = 處理順序 = 流水號遞增順序）；(2) `answersStore.getRanking('Q1')` 依 `adjudicatedAt` 排序的結果與流水號遞增順序一致，且 `rankingModule.getFinalFirst('Q1').serialNumber === 1`
- [x] T041 補正以下文件（僅改文件）：(1) `plan.md` 第 25 行「壓力測試為程序內模擬」改為「壓力測試在測試程序內啟動伺服器，讓 100 位學生透過 HTTP 路由同時送出」；(2) `tasks.md` Notes「壓力測試（T023）為程序內模擬，不影響生產資料」改為「壓力測試（T023）在測試程序內啟動伺服器並透過 HTTP 路由同時送出，使用假的環境變數與記憶體資料，不影響正式資料」

## 修正：測試不得依賴真實 .env

**原因**: `test/pages.test.js` 與 `test/teacherAuth.test.js` 在沒有 `.env` 的乾淨環境下，因 `src/config.js` 找不到 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH`、`GOOGLE_DRIVE_FOLDER_ID` 而整個測試檔失敗（`process.exit(1)`）。這兩個測試只設定了 3 個環境變數，缺少 002 新增的兩個 GOOGLE 假值；其他測試（`teacherLogout.test.js`、`studentAuth.test.js` 等）不載入 `src/config.js`，不受影響。

- [x] T042 在 `test/pages.test.js` 與 `test/teacherAuth.test.js` 載入任何模組前補上 `process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json'` 與 `process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id'`（與 `test/stress.test.js` 相同），確保在沒有 `.env` 的環境下也能通過；已確認其他所有測試檔中，只有這兩個確實載入 `src/config.js`（`pages.test.js` 透過 `src/server`，`teacherAuth.test.js` 透過 `src/services/teacherAuth`）且缺少 GOOGLE 假值

---

## 修正：圖表與程式一致性（人工檢查補正）

**原因**: `diagrams/003/` 三張 `.puml` 中使用了中文代稱、程式中不存在的元件（`答案輸入元件`、`搶答按鈕元件`、`題目狀態訂閱模組`）、不存在的類別（`QuestionStatusSnapshot`、`QuestionStatusItem`）、錯誤的 Socket 推送方式（`socketsStore`）、空函式 `updateProvisionalRanking` 被畫成取排名、自動重送邏輯描述有誤、送出順序與實際程式不符。

- [x] T043 修正 `diagrams/003/003-component.puml`、`003-class.puml`、`003-sequence.puml`：(1) 元件/參與者/類別改用程式實際名稱（`waiting.html`、`questions.html`、`answer.html`、`routes/student.js`、`store/serial.js` 等）；(2) 刪除不存在的前端元件與類別；(3) 題目狀態回傳改為實際格式 `{ ok, questions: [{ questionNumber, status, answerCells: [{ subLabel }], studentStatus }] }`；(4) Socket 推送改為 `req.app.get('io')` → `io.emit`，移除 `socketsStore`；(5) `updateProvisionalRanking` 標示為空函式；(6) 自動重送邏輯改為每次送出起算滿 3 秒重送；(7) 送出順序修正為 `requireStudentApi → 檢查必要欄位（400）→ serial.next() → 時間戳 → get（404）→ isQuestionOpen（FINISHED）→ validate（INVALID）→ 補 subLabel → save → enqueue → RECEIVED → setImmediate(processAll)`；重新產生三張 PNG
- [x] T044 二次修正三張圖
- [x] T045 修正 `003-component.puml`：`QueueProcessor --> AnswerStore : dequeueAll() / 標記 isDuplicate` 改為 `QueueProcessor --> AnswerStore : 標記 isDuplicate、設定 adjudicatedAt`（`dequeueAll` 是 `store/submitQueue.js` 本身的函式，不屬於 `AnswerStore` 的呼叫）；重新產生 PNG：(1) 003-class.puml：`SerialGenerator._counter` 改為 `counter`；新增 `answerValidator`（`services/answerValidator.js`，`validate(entries): { ok, reason }`）；補 `SubmitAPI → answerValidator : validate()`、`QueueProcessor → RankingModule : updateProvisionalRanking()`；(2) 003-component.puml：新增 `services/answerValidator.js` 元件與 `POST /api/student/answers → answerValidator` 連線；補 `waiting.html → GET /api/student/questions`（頁面載入時查詢）；(3) 003-sequence.puml：新增 `routes/questions.js` 參與者，教師開題/關題改為「教師 → routes/questions.js → store/questions.js / io.emit / …」；Session 過期回覆補 redirect 說明；新增第八節 Session 過期流程（server.js 每 60 秒掃描 socketsStore、emit session:expired、各學生頁面直接導向、斷線只刪同一 socket、教師 console 每 60 秒輪詢偵測 403 過期）；重新產生三張 PNG：`QueueProcessor --> AnswerStore : dequeueAll() / 標記 isDuplicate` 改為 `QueueProcessor --> AnswerStore : 標記 isDuplicate、設定 adjudicatedAt`（`dequeueAll` 是 `store/submitQueue.js` 本身的函式，不屬於 `AnswerStore` 的呼叫）；重新產生 PNG：(1) 003-class.puml：`SerialGenerator._counter` 改為 `counter`；新增 `answerValidator`（`services/answerValidator.js`，`validate(entries): { ok, reason }`）；補 `SubmitAPI → answerValidator : validate()`、`QueueProcessor → RankingModule : updateProvisionalRanking()`；(2) 003-component.puml：新增 `services/answerValidator.js` 元件與 `POST /api/student/answers → answerValidator` 連線；補 `waiting.html → GET /api/student/questions`（頁面載入時查詢）；(3) 003-sequence.puml：新增 `routes/questions.js` 參與者，教師開題/關題改為「教師 → routes/questions.js → store/questions.js / io.emit / …」；Session 過期回覆補 redirect 說明；新增第八節 Session 過期流程（server.js 每 60 秒掃描 socketsStore、emit session:expired、各學生頁面直接導向、斷線只刪同一 socket、教師 console 每 60 秒輪詢偵測 403 過期）；重新產生三張 PNG

---

## 修正：analyze 補強

**原因**: `/speckit-analyze` 指出 FR-025「每位學生每題只能送出一次」在 HTTP 路由層缺少測試；`test/rankingIntegration.test.js`（T030）直接操作 store，未經 `POST /api/student/answers` 路由，無法涵蓋 HTTP 層的去重行為。

- [x] T046 [P] [US6] 在 `test/submitApi.test.js` 新增測試「同一學生對同一題連續送出兩次」：(1) 兩次 POST 均回覆 `{ ok: true, result: 'RECEIVED' }`；(2) 執行 `submitQueue.processAll()` 後，`answersStore.getAllByQuestion('Q1', {})` 有 2 筆，第二筆（serialNumber 較大）`isDuplicate` 為 `true`；(3) `answersStore.getRanking('Q1')` 中該學生只出現 1 次，且為 serialNumber 較小（第一筆）（FR-025、FR-017）

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 無相依，立即可開始
- **Foundational (Phase 2)**: 依賴 Phase 1 完成 — 阻擋所有 API 路由實作
- **US1 (Phase 3)**: 依賴 Phase 1（T002 app.set('io', io)）；**T009 的頁面載入 GET 亦依賴 T010（GET /api/student/questions，Phase 4），建議 T010 與 T009 同步開發或先完成 T010**
- **US2 (Phase 4)**: 依賴 Phase 2 完成（T005 AnswerStore.findFirst）
- **US3 (Phase 5)**: 依賴 Phase 2 完成（T003 serial, T004 validator, T005 answers, T007 queue）
- **US5 (Phase 6)**: 依賴 Phase 2（T006 ranking, T007 queue）、Phase 4 T011（questions.html 已建立）、Phase 5 T013（answer.html 已建立）
- **US4 (Phase 7)**: 依賴 Phase 5 T013（answer.html 基礎建立後擴充）；建議在 US5 (Phase 6) 完成後進行，確保關題流程先驗証
- **US6 (Phase 8)**: 依賴 Phase 2 全部模組完成後可寫 T018–T021 及 T026；T022 依賴 Phase 5 T012；T023 依賴 Phase 2 T003、T005、T007；T026 依賴 T006（ranking.js）
- **Final Phase**: 依賴所有前面 Phase 完成

### User Story Dependencies

- **US1 (P1)**: Phase 2 無相依；Phase 3 依賴 T002
- **US2 (P1)**: 依賴 Foundational (Phase 2) 完成
- **US3 (P1)**: 依賴 Foundational (Phase 2) 完成
- **US5 (P1)**: 依賴 Foundational (Phase 2)、US2 T011、US3 T013 完成
- **US4 (P2)**: 依賴 US3 (Phase 5) 完成
- **US6 (P1)**: 依賴 Foundational (Phase 2) 完成（測試模組）

### Within Each Phase

- 相同檔案的任務必須依序執行（如 questions.js 先 T008 再 T015，answer.html 先 T013 再 T016 再 T014）
- 不同檔案且標記 [P] 的任務可平行執行

---

## Parallel Examples

### Phase 2 Foundational

```
並行執行（不同檔案）：
- T003: src/store/serial.js
- T004: src/services/answerValidator.js
- T005: src/store/answers.js
（T006 ranking 依賴 T005；T007 submitQueue 依賴 T006）
```

### Phase 4 US2

```
並行執行（不同檔案）：
- T010: src/routes/student.js (GET API)
- T011: public/student/questions.html
```

### Phase 5 US3

```
並行執行（不同檔案）：
- T012: src/routes/student.js (POST API)
- T013: public/student/answer.html
```

### Phase 6 US5

```
並行執行（不同檔案）：
- T015: src/routes/questions.js (finish route)
- T016: public/student/answer.html (question:finish listener)
- T017: public/student/questions.html (question:finish listener)
```

### Phase 8 US6

```
並行執行（不同檔案）：
- T018: test/serial.test.js
- T019: test/answerValidator.test.js
- T020: test/answersStore.test.js
- T021: test/submitQueue.test.js
- T022: test/submitApi.test.js
- T023: test/stress.test.js
- T026: test/rankingModule.test.js
```

---

## Implementation Strategy

### MVP First（User Stories 1–3 + 5）

1. 完成 Phase 1: Setup
2. 完成 Phase 2: Foundational（阻擋所有故事，必須先完成）
3. 完成 Phase 3: US1（自動跳轉）
4. 完成 Phase 4: US2（題目選單）
5. 完成 Phase 5: US3（作答送出）
6. 完成 Phase 6: US5（關題鎖定）——US3 完成後即可
7. **STOP and VALIDATE**: 手動測試完整搶答流程（開題 → 作答 → 關題）

### Incremental Delivery

1. Setup + Foundational → 後端基礎就緒
2. US1 → 學生可從等待畫面進入題目選單（MVP 入口）
3. US2 + US3 → 完整搶答操作可用（Demo 版本）
4. US5 → 關題流程完整（可實際課堂使用）
5. US4 → 加強重送可靠度（P2，可分開 Sprint）
6. US6 → 自動化測試驗收（CI 就緒）

---

## Notes

- [P] 任務 = 不同檔案、無未完成相依，可平行執行
- [Story] 標籤對應 spec.md 使用者故事，便於追蹤
- 修改既有檔案（questions.js、waiting.html）時注意不破壞 001/002 現有功能
- 測試中環境變數均使用假值（`GOOGLE_SERVICE_ACCOUNT_KEY_PATH=fake`），不連接 Google 服務
- 壓力測試（T023）在測試程序內啟動伺服器並透過 HTTP 路由同時送出，使用假的環境變數與記憶體資料，不影響正式資料
- Constitution 原則 7：所有 UI 文字、錯誤訊息、程式碼註解一律使用繁體中文
