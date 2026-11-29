# HTTP 路由合約：結果顯示與即時同步

**藍圖來源**: diagrams/004/004-component.puml、diagrams/004/004-sequence.puml

---

## 新增路由

### PATCH /api/teacher/questions/open-all

**實作位置**: `src/routes/questions.js`

**用途**: 一次將所有狀態為 `CLOSED` 的題目切換為 `OPEN`，並逐題廣播 `question:open` 事件。

**驗證**: `requireTeacher`

**Request Body**: 無

**成功回應** `200 OK`:
```json
{ "ok": true, "opened": 2 }
```
`opened` 為實際切換的題目數（若無 CLOSED 題目則為 0，仍為 200 而非錯誤）。

**錯誤回應**:
- `403`：由 `requireTeacher` 處理（`requireTeacher` 對 API 只回 403）

---

### GET /api/teacher/questions/:questionNumber/answers

**實作位置**: `src/routes/questions.js`

**用途**: 題目詳細頁初次載入時取得完整回答列表與暫定第一名；同時觸發 `answersBatchService.start()` 開始推送計時器（若題目仍 OPEN）。

**驗證**: `requireTeacher`

**路徑參數**:
- `questionNumber`: 題號字串，必須存在於 `questionsStore`，否則 404

**成功回應** `200 OK`:
```json
{
  "ok": true,
  "questionNumber": "1",
  "status": "OPEN",
  "first": {
    "studentId": "S001",
    "group": 3,
    "adjudicatedAtMs": 1735000000000
  },
  "firstConfirmed": false,
  "answers": [
    {
      "rank": 1,
      "studentId": "S001",
      "group": 3,
      "entries": [{ "subLabel": "(1)", "text": "答案文字" }],
      "adjudicatedAtMs": 1735000000000
    }
  ]
}
```

`first` 為 `null` 時表示尚無有效回答。`firstConfirmed: false` 表示題目仍 OPEN（暫定），`true` 表示 FINISHED（確定）。只列出 `adjudicatedAt !== null` 的回答（使用 `getAllByQuestion(qn, { excludeDuplicates: true })`）。
`adjudicatedAtMs` = `Number(adjudicatedAt / 1_000_000n)`（nanoseconds → ms）。

**錯誤回應**:
- `404`: `{ "ok": false, "error": "找不到指定題目" }`
- `403`：由 `requireTeacher` 處理（`requireTeacher` 對 API 只回 403）

---

### POST /api/teacher/settle

**實作位置**: `src/routes/settle.js`

**用途**: 教師按下「結算」。伺服器依序：
1. `activityPhase.isSettling() === true` → 回 409（早期返回）
2. `activityPhase.setSettling(true)`
3. 對每一題 OPEN 題目（逐題）：`updateStatus(qn, 'FINISHED') → io.emit('question:finish') → submitQueue.processAll() → rankingModule.finalizeRanking(qn) → answersBatchService.stop(qn)`
4. 找出所有 FINISHED 且尚未在 `getPublished()` 中的題號，呼叫 `markPublished(newlyFinished)`
5. `results = getPublished()` 所有已公布題目的第一名，`io.emit('settle:published', { results })`
6. `activityPhase.setSettling(false)`（在 `finally` 區塊中執行）

**驗證**: `requireTeacher`

**Request Body**: 無

**成功回應** `200 OK`:
```json
{
  "ok": true,
  "results": [
    { "questionNumber": "1", "first": { "studentId": "S001", "group": 3 } },
    { "questionNumber": "2", "first": null }
  ]
}
```

**錯誤回應**:
- `409`: `{ "ok": false, "error": "結算處理中，請稍候" }`（`isSettling() === true`）
- `403`：由 `requireTeacher` 處理（`requireTeacher` 對 API 只回 403）

**備注**: 結算後 `_isSettling` 恢復 `false`，教師可再次按下「結算」（FR-014）。已公布的題號不清除（`_published` 只增不減）。

---

### GET /teacher/question/:questionNumber（頁面路由）

**實作位置**: `src/routes/teacher.js`

**用途**: 題目詳細頁面（靜態 HTML），套用 `requireTeacher`。

**驗證**: `requireTeacher`（學生或未登入 → 403 / 302 導向）

**成功回應** `200 OK`: 回傳 `public/teacher/question.html`

**錯誤回應**:
- 學生身分：`403 權限不足`
- 未登入：302 導向 `/teacher/login`
- Session 過期：302 導向 `/teacher/login?expired=1`

---

## 修改路由

### GET /api/teacher/questions（修改：每題加入 first、firstConfirmed，FR-022）

每題用 `answersBatchService.buildAnswerList(qn)` 取得 first、firstConfirmed 後一併回傳：
```json
{
  "ok": true,
  "worksheetId": "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgVE2upms",
  "questions": [
    {
      "questionNumber": "1",
      "status": "OPEN",
      "answerCells": [...],
      "first": { "studentId": "S001", "group": 3, "adjudicatedAtMs": 1735000000000 },
      "firstConfirmed": false
    }
  ]
}
```
`first` 為 `null` 時表示尚無有效回答；`firstConfirmed: false` 為 OPEN（暫定），`true` 為 FINISHED（確定）。
`console.html` 修改後會用 `worksheetId` 自動選回對應的學習單下拉選項（FR-020），並顯示每題第一名（FR-022）。

---

### PATCH /api/teacher/questions/:questionNumber/open（修改：開題後啟動彙整計時器，FR-022）

現有行為不變，新增：開題成功後呼叫 `answersBatchService.start(qn, io)` 啟動該題的 300 ms 彙整計時器（若計時器已存在則跳過）。

---

### PATCH /api/teacher/questions/open-all（修改：每題開題後啟動計時器，FR-022）

現有行為不變，新增：每一題成功切換為 OPEN 後呼叫 `answersBatchService.start(q.questionNumber, io)`。

---

### POST /api/teacher/import（修改：匯入成功後清除並通知，FR-021）

**修改位置**: `src/routes/questions.js`

`store.setWorksheet` 成功後，在回應前依序執行：
1. `answersBatchService.stopAll()`
2. `answersStore.clear()`
3. `rankingModule.clear()`
4. `submitQueue.reset()`
5. `serial.reset()`
6. `activityPhase.clearPublished()` + `activityPhase.nextRound()`
7. `io.emit('worksheet:imported', { round: activityPhase.getRound() })`

**成功回應** `200 OK`（新增 `round`）：
```json
{ "ok": true, "round": 1, "questions": [...] }
```

---

### GET /api/student/questions（修改：新增 publishedResults 與 round）

**修改位置**: `src/routes/student.js`

現有行為不變，新增選用欄位 `publishedResults`（僅在有已公布題目時才附上）與必要欄位 `round`：

```json
{
  "ok": true,
  "round": 1,
  "questions": [
    {
      "questionNumber": "1",
      "status": "FINISHED",
      "answerCells": [{ "subLabel": "" }],
      "studentStatus": "SUBMITTED"
    }
  ],
  "publishedResults": [
    {
      "questionNumber": "1",
      "first": { "studentId": "S001", "group": 3 },
      "myGroupWon": false
    }
  ]
}
```

**安全性**（FR-015、FR-016）：
- `publishedResults` 只包含 `activityPhase.getPublished()` 中的題號
- 每筆只回傳第一名的 `studentId` 與 `group`，不回傳答案內容或其他學生資訊
- 未公布的題目不出現在陣列中

---

## 前端頁面路由彙整

| 路徑 | 說明 | 中介層 |
|------|------|--------|
| `GET /teacher/console` | 教師控制台（現有） | `requireTeacher` |
| `GET /teacher/question/:qn` | 題目詳細頁（新增） | `requireTeacher` |
| `GET /student/questions` | 學生題目選單（現有） | `requireStudent` |
| `GET /student/answer` | 學生作答頁（現有） | `requireStudent` |
