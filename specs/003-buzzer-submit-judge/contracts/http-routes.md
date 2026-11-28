# HTTP 路由合約：搶答送出與判定

**藍圖來源**: diagrams/003/003-component.puml、diagrams/003/003-sequence.puml

---

## 新增路由（003 實作）

### GET /api/student/questions

**用途**：學生進入或重新整理題目選單頁、作答頁時，取得全部題目狀態與本學生的送出狀態。

**驗證**：`requireStudentApi`（無 Session → 401 JSON；Session 過期 → 401 JSON）

**成功回應** `200 OK`:
```json
{
  "ok": true,
  "questions": [
    {
      "questionNumber": "1",
      "status": "CLOSED",
      "answerCells": [{ "subLabel": "" }],
      "studentStatus": "NOT_ANSWERED"
    },
    {
      "questionNumber": "2",
      "status": "OPEN",
      "answerCells": [
        { "subLabel": "(1)" },
        { "subLabel": "(2)" }
      ],
      "studentStatus": "SUBMITTED"
    }
  ]
}
```

**備注**：`answerCells` 只回傳 `subLabel`，不回傳 `rowIndex`/`columnIndex`（前端只需知道標示文字以顯示輸入框）。

`studentStatus` 可能值：
- `NOT_ANSWERED`：本學生尚未對此題送出（包含題目尚未開放）
- `SUBMITTED`：伺服器已收到本學生此題的答案

**錯誤回應**：
- `401`：`{ "ok": false, "error": "請先登入", "redirect": "/student/login" }`
- `401`：`{ "ok": false, "error": "登入已過期，請重新登入", "redirect": "/student/login?expired=1" }`

---

### POST /api/student/answers

**用途**：學生送出搶答答案。

**驗證**：`requireStudentApi`

**Request Body**（單題）：
```json
{
  "questionNumber": "1",
  "content": {
    "entries": [{ "text": "學生的答案文字" }]
  }
}
```

題組範例（entries 依 answerCells 順序排列）：
```json
{
  "questionNumber": "2",
  "content": {
    "entries": [
      { "text": "第一小題答案" },
      { "text": "第二小題答案" }
    ]
  }
}
```

**備注**：前端依 `answerCells` 順序顯示輸入框，送出時按同樣順序放入 `entries`；`subLabel` 由伺服器從 `questionsStore` 的 `answerCells[i].subLabel` 補入，不需前端傳送。

**成功回應**（題目開放中）`200 OK`:
```json
{ "ok": true, "result": "RECEIVED" }
```

**成功回應**（題目已截止）`200 OK`:
```json
{ "ok": false, "result": "FINISHED" }
```

**成功回應**（判定無效）`200 OK`:
```json
{ "ok": false, "result": "INVALID", "reason": "答案不可超過 300 字" }
```

**錯誤回應**：
- `401`：`{ "ok": false, "error": "請先登入", "redirect": "/student/login" }`
- `401`：`{ "ok": false, "error": "登入已過期，請重新登入", "redirect": "/student/login?expired=1" }`
- `400`：`{ "ok": false, "error": "請提供 questionNumber 與 content" }`（缺少必要欄位）
- `404`：`{ "ok": false, "error": "找不到指定題目" }`

**備注**：
- 伺服器收到請求後立即記錄 `receivedAt`（`Date.now()`）與 `receivedAtHr`（`process.hrtime.bigint()`）及流水號，**再**檢查題目是否開放
- 無效答案（格式錯誤）不儲存、不排入佇列，回傳 `result: "INVALID"`
- 重複送出（同一學生同一題，如自動重送）：伺服器一律照常儲存至 AnswerStore 並回覆 `RECEIVED`（題目仍開放時）；QueueProcessor 以 `_processedSet` 確保只有 serialNumber 最小的第一筆計入排名

---

## 修改路由（003 修改 002 的 questions.js）

### PATCH /api/teacher/questions/:questionNumber/open

**修改內容**：在 `store.updateStatus()` 成功後，新增推送 Socket.IO 事件 `question:open`（見 socketio-events.md）。其餘行為不變。

### PATCH /api/teacher/questions/:questionNumber/finish

**修改內容**：在 `store.updateStatus()` 成功後，依序執行以下步驟（同步）：
1. 推送 Socket.IO 事件 `question:finish`（見 socketio-events.md）
2. 呼叫 `queueProcessor.processAll()` 處理佇列中剩餘的答案（若佇列已空則跳過迴圈）
3. 呼叫 `rankingModule.finalizeRanking(questionNumber)` 確定最終第一名（**無論佇列是否有剩餘答案，均執行此步驟**）

步驟 2、3 由路由直接呼叫，不依賴學生送出時的背景 `processAll`。

---

## 前端頁面路由（靜態 HTML）

| 路徑 | 說明 |
|------|------|
| `GET /student/questions` | 題目選單頁 |
| `GET /student/answer` | 作答頁（`?questionNumber=N` 查詢字串指定題號） |

以上由 `src/routes/student.js` 提供，套用 `requireStudent` 中介層（無 Session → 302 導向 `/student/login`）後，回傳對應的靜態 HTML 檔案。
