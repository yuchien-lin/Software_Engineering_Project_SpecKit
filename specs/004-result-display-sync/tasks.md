# Tasks: 結果顯示與即時同步

**Input**: Design documents from `specs/004-result-display-sync/`

**Branch**: `004-result-display-sync`

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (US1–US4)

---

## Phase 1: Setup（共用基礎架構）

**Purpose**: 新增模組骨架，確保後續各 Story 可獨立進行。

- [x] T001 在 `src/routes/settle.js` 建立 Express Router 骨架（`module.exports = router`），暫無路由實作
- [x] T002 [P] 在 `src/store/activityPhase.js` 建立模組骨架，匯出 `isSettling / setSettling / markPublished / getPublished / reset`，初始值：`_isSettling = false`，`_published = new Set()`
- [x] T003 [P] 在 `src/services/answersBatchService.js` 建立模組骨架，匯出 `start(qn, io) / stop(qn) / stopAll()`，內部維護 `Map<questionNumber, {timer, lastAdjudicatedCount}>`
- [x] T004 [P] 在 `public/teacher/question.html` 建立 HTML 骨架（`<title>`、空的 `<body>`，socket.io 用戶端 script 的載入方式與 `public/student/questions.html` 相同）
- [x] T005 在 `src/server.js` 將 settleRouter 掛載：`app.use(settleRouter)` — 與 `src/routes/questions.js` 的路由相同的方式掛載（`app.use`），放在現有路由掛載處

**Checkpoint**: 骨架完成，`npm start` 無報錯，現有測試全部通過

---

## Phase 2: Foundational（阻塞所有 Story 的共同前提）

**Purpose**: 教師 Socket.IO 連線授權 — 未完成前 US2 的 `answers:batch` 推送與 US3 的 `settle:published` 推送均無法作業。

**⚠️ CRITICAL**: 完成後才可進行 US2、US3

- [x] T006 修改 `src/server.js`：在 `io.use()` 的現有學生拒絕邏輯之前新增教師分支（`if (s.role === 'teacher') { socket.data.role = 'teacher'; socket.data.sessionId = req.sessionID; return next(); }`）
- [x] T007 修改 `src/server.js`：在 `io.on('connection')` 現有學生邏輯之前新增教師分支（`if (socket.data.role === 'teacher') { socket.join('teacher:room'); return; }`）

**驗證**: 以教師帳號在瀏覽器開啟頁面，Socket.IO 連線不再被拒絕（可在 DevTools Network 確認 `upgrade` 成功）；學生連線與踢除邏輯不受影響

**Checkpoint**: Foundation ready — US2、US3 可開始

---

## Phase 3: User Story 1 — 教師逐題管理搶答狀態（Priority: P1）🎯 MVP

**Goal**: 控制台新增「全部開放」與「查看」按鈕；題目詳細頁面骨架可存取（僅顯示靜態資訊）。

**Independent Test**: 在控制台點擊「全部開放」，確認只有 CLOSED 題目變為 OPEN；點擊「查看」可導向 `/teacher/question/:qn` 且非教師帳號被拒絕（403 或 302）。

### Tests for User Story 1

- [x] T032 [P] [US1] 在 `test/openAll.test.js` 實作測試：只有 CLOSED 題目變 OPEN、`opened` 數量正確、無 CLOSED 時回 `opened: 0`；學生身分呼叫回 403
- [x] T033 [P] [US1] 在 `test/pages.test.js` 補測試：`GET /teacher/question/:qn` 學生身分回 403、未登入 302 導向 `/teacher/login`、教師回 200（FR-015a）

### Implementation for User Story 1

- [x] T008 [P] [US1] 在 `src/routes/questions.js` 新增 `PATCH /api/teacher/questions/open-all`：只對 `status === 'CLOSED'` 的題目呼叫 `updateStatus`，逐題廣播 `question:open`，回傳 `{ ok: true, opened: N }`；無 CLOSED 題目時 `opened: 0`，仍回 200
- [x] T009 [P] [US1] 在 `src/routes/teacher.js` 新增 `GET /teacher/question/:questionNumber`：套用 `requireTeacher`，回傳 `public/teacher/question.html`；學生→403，未登入→302 `/teacher/login`，session 過期→302 `/teacher/login?expired=1`
- [x] T010 [US1] 修改 `public/teacher/console.html`：在每一題列表項目加入「查看」按鈕，點擊後導向 `/teacher/question/:qn`；新增「全部開放」按鈕，點擊後呼叫 `PATCH /api/teacher/questions/open-all`，依回應更新各題狀態顯示
- [x] T011 [US1] 修改 `public/teacher/console.html`：加入「結算」按鈕骨架（呼叫待 US3 實作；本 task 只建立按鈕，可暫 disabled）

**Checkpoint**: US1 可獨立測試 — 控制台可全部開放、可導向題目詳細頁、非教師帳號無法存取

---

## Phase 4: User Story 2 — 題目頁面顯示學生作答排名（Priority: P1）

**Goal**: 教師詳細頁初次載入取得回答列表，之後每 300 ms 由伺服器彙整推送更新；停止後標示確定第一名。

**Independent Test**: 有三名學生作答後教師開啟詳細頁，確認回答依判定時間排序，頁面每 300 ms 自動更新，「暫定第一名」在停止後變為「第一名」；學生端不收到 `answers:batch` 事件（DevTools 確認）。

**Prerequisites**: Phase 2（教師 Socket.IO room）完成

### Tests for User Story 2

- [x] T034 [P] [US2] 在 `test/questionAnswersApi.test.js` 實作測試：題號不存在回 404；重複送出不出現在列表（`excludeDuplicates: true`）；沒有判定時間的回答不列出；OPEN 時 `firstConfirmed` 為 `false`，FINISHED 時為 `true` 且 `first` 來自 `getFinalFirst`

### Implementation for User Story 2

- [x] T012 [US2] 在 `src/routes/questions.js` 新增 `GET /api/teacher/questions/:questionNumber/answers`：套用 `requireTeacher`；`qn` 不存在→404；使用 `getAllByQuestion(qn, { excludeDuplicates: true })` 並只列出 `adjudicatedAt !== null` 的回答；`adjudicatedAtMs = Number(adjudicatedAt / 1_000_000n)`；OPEN 時用 `rankingModule.getProvisionalFirst`（`firstConfirmed: false`），FINISHED 時用 `rankingModule.getFinalFirst`（`firstConfirmed: true`）；若題目 OPEN 則呼叫 `answersBatchService.start(qn, io)`；回傳格式依 `contracts/http-routes.md`
- [x] T013 [US2] 實作 `src/services/answersBatchService.js`：`start(qn, io)` — 若計時器已存在則跳過；建立 `setInterval` 300 ms（300 ms 為 spec FR-009 規定 0.2～0.5 秒範圍內的選定值）；每次觸發比較「已有判定時間的回答筆數（`adjudicatedAt !== null` 的筆數）」與 `lastAdjudicatedCount`，有新增才推送 `io.to('teacher:room').emit('answers:batch', payload)`，payload 格式依 `contracts/socketio-events.md`；`timer.unref()`；`stop(qn)` 清除計時器；`stopAll()` 清除所有計時器
- [x] T014 [US2] 修改 `src/routes/questions.js` 中 `PATCH /:questionNumber/finish` 路由：在現有 `updateStatus → io.emit('question:finish') → submitQueue.processAll() → finalizeRanking(qn)` 序列完成後，新增 `answersBatchService.stop(qn)` 呼叫
- [x] T015 [US2] 實作 `public/teacher/question.html`：頁面載入時從 URL 解析題號，呼叫 `GET /api/teacher/questions/:qn/answers` 取得初始資料；渲染回答列表（rank、studentId、group、entries、adjudicatedAtMs）及 first/firstConfirmed 標示；監聽 `answers:batch`（題號相符）→ 更新列表；監聽 `question:finish`（題號相符）→ 重新呼叫 GET API 取得 `firstConfirmed: true` 並更新「第一名」標示；介面文字使用繁體中文；API 回 403 且訊息含「過期」時，比照 `public/teacher/console.html` 的 `redirectIfExpired` 導向 `/teacher/login?expired=1`；時序說明：PATCH .../finish 與結算的 updateStatus → io.emit('question:finish') → submitQueue.processAll() → finalizeRanking(qn) 在同一次同步執行中完成（processAll 為同步函式），教師頁收到 question:finish 後發出的 GET 請求一定在 finalizeRanking 完成之後處理，不需要延遲

**Checkpoint**: US2 可獨立測試 — 教師詳細頁批次更新，學生不收到 answers:batch

---

## Phase 5: User Story 3 — 教師結算並公布結果給學生（Priority: P2）

**Goal**: 教師按「結算」→ 自動停止 OPEN 題目 → 公布 settle:published；學生端即時顯示結果；重新整理後由 GET API 還原。

**Independent Test**: 兩題 OPEN 時按結算，確認兩題自動 FINISH、settle:published 廣播、學生端顯示每題第一名與 myGroupWon；無有效回答的題目顯示「沒有第一名」；再次結算時 409 返回；頁面重整後結果仍在。

**Prerequisites**: Phase 2（教師 Socket.IO room）完成

### Tests for User Story 3（spec.md 明確要求整合測試）

- [x] T016 [P] [US3] 在 `test/settleRoute.test.js` 實作整合測試：覆蓋正常結算（OPEN→FINISH→公布）、409 重複結算、空回答時 `first: null`、finally 確保 isSettling 恢復 false；結算前已被教師手動停止（FINISHED）、尚未公布的題目，結算後必須出現在 results 與 `getPublished()` 中；結算後再開放新題目、停止後再次結算，新題目被公布，先前已公布的結果仍在（`_published` 只增不減）；使用 `activityPhase.reset()` 隔離狀態
- [x] T017 [P] [US3] 在 `test/answersBatch.test.js` 實作整合測試：覆蓋計時器啟動/停止、只有已判定回答才觸發推送、stopAll 清除所有計時器；使用假 io 物件驗證推送
- [x] T018 [P] [US3] 在 `test/settleSecurityLeak.test.js` 實作整合測試：結算前呼叫 `GET /api/student/questions`，確認回應不含 `publishedResults`；結算後才出現；response 中不含其他學生的 answer 內容（FR-015、FR-016）

### Implementation for User Story 3

- [x] T019 [US3] 實作 `src/store/activityPhase.js`：依 data-model.md 完整實作 `isSettling / setSettling / markPublished / getPublished / reset`；`_published` 只增不減（FR-014）
- [x] T020 [US3] 在 `test/activityPhase.test.js` 實作單元測試：覆蓋所有方法，包含重複 markPublished 的冪等性
- [x] T021 [US3] 實作 `src/routes/settle.js`：`POST /api/teacher/settle`；套用 `requireTeacher`；依 `contracts/http-routes.md` 的 6 步驟流程實作（isSettling→409、setSettling(true)、逐 OPEN 題 updateStatus/question:finish/processAll()/finalizeRanking/stop、markPublished 新 FINISHED、getPublished 取全部結果/settle:published、finally setSettling(false)）；`io` 由 `req.app.get('io')` 取得
- [x] T022 [US3] 修改 `src/routes/student.js` `GET /api/student/questions`：在現有回應加入選用欄位 `publishedResults`（只在 `activityPhase.getPublished().length > 0` 時附上）；每筆含 `questionNumber`、`first`（`{ studentId, group } | null`）、`myGroupWon`（`first !== null && first.group === studentGroup`）；`studentGroup` 由 `studentsStore.get(studentId).group` 取得（FR-015、FR-016）
- [x] T023 [US3] 修改 `public/teacher/console.html`：「結算」按鈕點擊後呼叫 `POST /api/teacher/settle`；處理中按鈕 disabled 且文字改為「結算中…」；409 時提示使用者；成功後恢復按鈕（FR-010）
- [x] T024 [US3] 修改 `public/student/questions.html`：監聽 `settle:published`→ 在同一畫面顯示每題第一名（studentId + group）與 myGroupWon；`first === null` 時顯示「沒有第一名」（FR-013）；題目列表與結算結果共存在同一畫面（FR-014）；介面文字使用繁體中文

**Checkpoint**: US3 可獨立測試 — 結算流程完整，學生端即時顯示，整合測試全通過

---

## Phase 6: User Story 4 — 斷線重連與頁面重整後狀態還原（Priority: P2）

**Goal**: 學生重整後草稿保留；教師重整後控制台自動選回學習單；學生重整後結算結果還原。

**Independent Test**: 學生在 answer.html 輸入後重整，輸入框保留內容；教師重整 console.html，學習單下拉自動選回正確項目；學生重整 questions.html，publishedResults 仍顯示。

**Prerequisites**: US3 中 `GET /api/student/questions` 的 `publishedResults` 欄位（T022）完成

### Implementation for User Story 4

- [x] T025 [P] [US4] 修改 `public/student/answer.html`：每次輸入欄位變動時，以 `localStorage` key `draft:{studentId}:{questionNumber}` 儲存答案陣列（JSON）；頁面載入時若 key 存在且題目狀態為 OPEN 且 `studentStatus === 'NOT_ANSWERED'` 則回填；POST 成功（`result: 'RECEIVED'`）後清除 key；收到 `question:finish`（題號相符）後清除 key；localStorage 操作以 try/catch 靜默降級（FR-019）
- [x] T026 [P] [US4] 修改 `public/teacher/console.html`：頁面載入時呼叫 `GET /api/teacher/questions`，以回應中的 `worksheetId` 自動選回下拉選單對應選項（FR-020）
- [x] T027 [US4] 修改 `public/student/questions.html`：頁面載入與重新連線時呼叫 `GET /api/student/questions`，若回應含 `publishedResults`，在同一畫面渲染已公布的結果（FR-018）；與 T024 的 `settle:published` 共用同一個渲染函式

**Checkpoint**: US4 可獨立測試 — 草稿保留、控制台還原、結算結果還原均通過

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: 安全、樣式、一致性收尾

- [x] T028 [P] 確認所有介面文字（按鈕 label、錯誤提示、狀態標示）為繁體中文（原則 7）；逐一核查新增的 HTML 頁面與 JSON 錯誤訊息
- [x] T029 [P] 確認錯誤訊息不含堆疊追蹤或內部欄位名（原則 2）；`settle.js` 錯誤處理不回傳 `err.stack`；並逐一確認所有 `/api/teacher/` 路由（含新增的 `open-all`、`/:qn/answers`、`settle`）都套用 `requireTeacher`（SC-006）
- [x] T030 執行 `npm test` 確認現有測試與新增測試全部通過；回報通過數量與失敗原因
- [x] T031 [P] 依 `specs/004-result-display-sync/quickstart.md` 逐場景手動驗證（場景 1–7）；記錄各場景通過/失敗（結果見 verification.md 二、人工驗證）
- [x] T035 圖表一致性檢查（constitution 原則 1）：逐一比對 `diagrams/004/` 三張圖與實作後的程式（函式名稱、API 路徑、Socket.IO 事件、呼叫順序），不一致處更新對應 `.puml`；類別圖的 `Answer` 補上 `group` 欄位；執行 `java -jar plantuml.jar "./diagrams/004/*.puml"` 重新產生 PNG
- [x] T036 建立 `specs/004-result-display-sync/verification.md`，格式比照 `specs/003-buzzer-submit-judge/verification.md`：自動測試結果（逐檔數量與總數）、人工驗證結果（quickstart 場景 1–7）、問題與修正紀錄、SpecKit 流程紀錄、已知限制；SC-004 引用 003 的 `test/stress.test.js`（100 人同時送出）結果；SC-003 以人工驗證記錄
- [x] T037 [P] 新增 `test/importClear.test.js`（FR-021）：匯入成功後 `answersStore`、`rankingModule`、`submitQueue`、`serial`、`activityPhase.getPublished()` 均已清空，`activityPhase.getRound()` 遞增，學生 `studentStatus` 回到 `NOT_ANSWERED`，`GET /api/student/questions` 回應包含 `round`；使用假環境變數，mock `parseWorksheet` 與 `createSheetsClient` 避免呼叫外部 API
- [x] T039 [P] 新增 `test/teacherQuestionsFirst.test.js`（FR-022）：GET /api/teacher/questions 回傳每題 first、firstConfirmed（OPEN 無回答為 null、OPEN 有回答為暫定、FINISHED 有回答為確定）；PATCH .../open 與 open-all 後計時器已啟動（以 stop 驗證）
- [x] T040 實作 FR-022：(a) `src/routes/questions.js`：GET /api/teacher/questions 每題用 `answersBatchService.buildAnswerList(qn)` 取得 first、firstConfirmed 後合併回傳；PATCH .../open 開題成功後呼叫 `answersBatchService.start(qn, io)`；PATCH .../open-all 每題開題成功後呼叫 `answersBatchService.start(q.questionNumber, io)`。(b) `public/teacher/console.html`：renderQuestions 在每題列表項目加入第一名標示（`<span class="first-label">` + textContent）；連上 socket.io（載入方式與 question.html 相同）；收到 `answers:batch` 時只更新該題的第一名 span；收到 `question:finish` 與 `worksheet:imported` 時呼叫 `loadQuestions()`
- [x] T038 實作 FR-021：(a) `src/store/activityPhase.js` 新增 `clearPublished()`（清除 `_published`）、`nextRound()`（`_round += 1`）、`getRound()`（回傳 `_round`）；(b) `src/routes/questions.js` 的 `POST /api/teacher/import` 成功後依序呼叫 `answersBatchService.stopAll()`、`answersStore.clear()`、`rankingModule.clear()`、`submitQueue.reset()`、`serial.reset()`、`activityPhase.clearPublished()`、`activityPhase.nextRound()`、`io.emit('worksheet:imported', { round: activityPhase.getRound() })`，回應加入 `round` 欄位；(c) `src/routes/student.js` 的 `GET /api/student/questions` 回應加入 `round: activityPhase.getRound()`；(d) `public/student/answer.html` 草稿 key 改為 `draft:{round}:{studentId}:{questionNumber}`，`round` 由 `GET /api/student/questions` 的 `round` 欄位取得；收到 `worksheet:imported` 後若 round 改變則導向 `/student/questions`；(e) `public/student/questions.html` 收到 `worksheet:imported` 後呼叫 `loadQuestions()`；(f) `public/teacher/question.html` 收到 `worksheet:imported` 後導向 `/teacher/console`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: 無依賴 — 立刻開始
- **Foundational (Phase 2)**: 依賴 Phase 1 完成 — **阻塞 US2、US3**
- **US1 (Phase 3)**: 只依賴 Phase 1（不依賴 Phase 2）— 可與 Phase 2 並行
- **US2 (Phase 4)**: 依賴 Phase 2（需要教師 Socket.IO room）
- **US3 (Phase 5)**: 依賴 Phase 2（需要 Socket.IO 廣播）
- **US4 (Phase 6)**: 依賴 US3 T022（`publishedResults` 欄位）
- **Polish (Phase 7)**: 依賴所有 Story 完成

### User Story Dependencies

- **US1**: 可在 Phase 1 完成後立刻開始（T008–T011 均不依賴教師 socket）
- **US2**: 依賴 Phase 2（T006–T007）
- **US3**: 依賴 Phase 2（T006–T007）；US2 的 T014 會影響 answersBatchService.stop，建議先完成
- **US4**: T025–T026 可在 US3 完成後並行；T027 確認 US3 的 T024

### Within Each User Story

- Models/Stores → Services → Routes → Frontend
- 測試任務（T032–T034、T016–T018）標 [P] — 可與 implementation 並行起草，但須在對應實作完成後執行通過
- T035（圖表一致性）、T036（verification.md）依賴所有實作完成，排在 T030、T031 之後

### Parallel Opportunities

- Phase 1 中 T002、T003、T004 可三路並行
- Phase 2 完成後 US1（T032、T033、T008–T011）與 US2（T034、T012–T015）可並行
- US3 測試（T016–T018）可在 US3 實作進行時並行起草
- T035、T036 排在 T030、T031 之後執行（依賴所有實作完成）；T035 與 T036 可並行

---

## Parallel Example: User Story 2 & 3 同時進行

```text
# 完成 Phase 1 + Phase 2 後：

[開發者 A] US2:
  T012 → T013 → T014 → T015

[開發者 B] US3 測試起草（可先行）：
  T016 [P]  T017 [P]  T018 [P]   ← 並行
  T019 → T020 → T021 → T022 → T023 → T024
```

---

## Implementation Strategy

### MVP First（User Story 1 Only）

1. 完成 Phase 1: Setup
2. 完成 Phase 3: US1（不依賴 Phase 2）
3. **STOP & VALIDATE**：控制台「全部開放」與「查看」可用，題目詳細頁存取控制正確
4. 部署或展示基本 MVP

### Incremental Delivery

1. Phase 1 → Phase 3 (US1) → 驗證 → MVP ✅
2. 加入 Phase 2 → Phase 4 (US2) → 驗證 → 教師即時看到排名 ✅
3. 加入 Phase 5 (US3) → 驗證 → 結算與學生端結果公布 ✅
4. 加入 Phase 6 (US4) → 驗證 → 斷線重連與頁面還原 ✅
5. Phase 7 Polish → 最終交付

---

## Notes

- [P] = 不同檔案、無未完成依賴，可並行
- [USN] 標籤對應 spec.md 的 User Story N
- 每個 Story 設計為可獨立完成與測試（`activityPhase.reset()` 供測試隔離）
- constitution.md 要求：所有介面文字與程式碼註解使用繁體中文；不引入新套件；每個新增模組需有測試
- 避免跨 Story 共享未完成狀態；測試間需呼叫 `freshAll()` 或 `reset()` 清除 store

---

## Phase 8: Convergence

- [x] T041 更新 `diagrams/004/004-class.puml`：在 ActivityPhase 補上 `clearPublished()`、`nextRound()`、`getRound()`；在 answersBatchService 補上 `isRunning(qn)`；更新 console.html note 加入 FR-022 socket 監聽與 first-label；執行 `java -jar plantuml.jar "./diagrams/004/*.puml"` 重新產生 PNG per Constitution 原則 1 (partial)
- [x] T042 更新 `diagrams/004/004-component.puml`：ActivityPhase note 加入新方法；Store 包新增 `store/serial.js`；補 `worksheet:imported → console.html / questions.html / answer.html` 推送連線；補 `answers:batch → console.html` 推送連線；重新產生 PNG per Constitution 原則 1 (partial)
- [x] T043 更新 `diagrams/004/004-sequence.puml`：新增 FR-021 匯入清除段落（clearPublished/nextRound/worksheet:imported）；新增 FR-022 console.html 第一名即時更新段落（answers:batch → console.html）；在 open 與 open-all 段落補 answersBatchService.start() 呼叫；重新產生 PNG per Constitution 原則 1 (partial)
- [x] T044 更新 `specs/004-result-display-sync/verification.md`：自動測試總數更正為 158（由 147）；新增 test/importClear.test.js（6 個）與 test/teacherQuestionsFirst.test.js（5 個）至測試統計表 per Constitution 原則 6 (partial)
