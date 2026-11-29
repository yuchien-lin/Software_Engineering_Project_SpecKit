# Socket.IO 事件合約：結果顯示與即時同步

**藍圖來源**: diagrams/004/004-component.puml、diagrams/004/004-sequence.puml

**基礎合約**: 沿用 `specs/001-login-auth/contracts/socketio-events.md`（命名空間 `/`、連線驗證）與 `specs/003-buzzer-submit-judge/contracts/socketio-events.md`（`question:open`、`question:finish`）。

---

## 伺服器架構變更：教師 Socket.IO 連線

### 修改 `src/server.js`

學生的驗證與連線邏輯維持現有程式不變，只新增教師分支。

**io.use() 中新增教師分支**（插入在現有 `role !== 'student'` 拒絕之前）：

```js
// 新增：教師分支
if (s.role === 'teacher') {
  socket.data.role = 'teacher';
  socket.data.sessionId = req.sessionID;
  return next();
}
```

**io.on('connection') 中新增教師分支**（插入在現有學生邏輯之前）：

```js
// 新增：教師加入專屬 room，不加入 socketsStore
if (socket.data.role === 'teacher') {
  socket.join('teacher:room');
  return;
}
```

**安全性**：學生無法透過任何機制加入 `teacher:room`（join 只在伺服器端的教師分支呼叫，前端無法呼叫 `socket.join()`）。

---

## 伺服器 → 客戶端：新增事件

### `answers:batch`

**觸發時機**: `answersBatchService` 計時器（每 300 ms）偵測到該題已有判定時間的回答筆數增加，且 `io.to('teacher:room')` 中有連線教師。

**推送目標**: **僅** `io.to('teacher:room')`，**不使用** `io.emit()`（FR-015）。

**Payload**:
```json
{
  "questionNumber": "1",
  "answers": [
    {
      "rank": 1,
      "studentId": "S001",
      "group": 3,
      "entries": [{ "subLabel": "(1)", "text": "答案文字" }],
      "adjudicatedAtMs": 1735000000000,
    }
  ],
  "first": {
    "studentId": "S001",
    "group": 3,
    "adjudicatedAtMs": 1735000000000
  },
  "firstConfirmed": false
}
```

`first` 為 `null` 表示尚無有效回答。`firstConfirmed: false` 表示 OPEN（暫定），`true` 表示 FINISHED（確定）。

**前端行為**（`public/teacher/question.html`、`public/teacher/console.html`）：
- `question.html`：收到後更新回答列表與暫定第一名顯示
- `console.html`：收到後只更新該題列表項目的第一名標示（不重新載入整個列表）
- 若 `first !== null` 且 `firstConfirmed === false`，顯示「暫定第一名」標示
- 收到 `question:finish` 且題號相同時，重新呼叫 `GET /api/teacher/questions/:qn/answers`，讓 `first.firstConfirmed` 變 `true`，顯示「第一名」（計時器已停止）

**計時器生命週期**:
- 啟動：`GET /api/teacher/questions/:qn/answers` 被呼叫且題目 OPEN 時（若計時器已存在則跳過）
- 停止：呼叫 `answersBatchService.stop(qn)`，觸發時機為：
  - `PATCH /api/teacher/questions/:qn/finish` 路由
  - `POST /api/teacher/settle` 自動停止每一題 OPEN 題目時

---

### `settle:published`

**觸發時機**: `POST /api/teacher/settle` 完成所有題目結算後，向**所有**連線用戶廣播（`io.emit()`）。

**推送目標**: `io.emit()`（所有連線用戶，含學生）

**Payload**:
```json
{
  "results": [
    { "questionNumber": "1", "first": { "studentId": "S001", "group": 3 } },
    { "questionNumber": "2", "first": null }
  ]
}
```

**前端行為**（`public/student/questions.html`）：
- 收到後在同一畫面顯示每題的第一名結果（`questionNumber`、`first.studentId`、`first.group`）
- 若 `first === null`，顯示「沒有第一名」（FR-013）
- 顯示自己的組別是否搶到（`myGroup === first.group`）
- 題目列表與結算結果顯示在同一畫面（FR-014）

**備注**: `questions.html` 已有 `settle:published` 的 socket 監聽，結算後學生重新整理時改由 `GET /api/student/questions` 的 `publishedResults` 欄位還原狀態（無需再次等待事件）。

---

### `worksheet:imported`

**觸發時機**: `POST /api/teacher/import` 成功、清除各 store 並遞增 round 後，向**所有**連線用戶廣播（`io.emit()`）。

**推送目標**: `io.emit()`（所有連線用戶，含學生）

**Payload**:
```json
{ "round": 1 }
```

**前端行為**（FR-021）：
- `public/student/questions.html`：收到後呼叫 `loadQuestions()`，重新拉取題目選單（舊結算結果隨之清除）
- `public/student/answer.html`：收到後若當前 round 與 payload.round 不同，導向 `/student/questions`（作答頁已過時）
- `public/teacher/question.html`（教師題目詳細頁）：收到後導向 `/teacher/console`（舊資料已清除）

---

## 沿用事件（本功能繼續使用）

| 事件 | 方向 | 觸發 | 說明 |
|------|------|------|------|
| `question:open` | S→C | `PATCH .../open` 與 `PATCH .../open-all`（逐題） | 學生端更新按鈕狀態 |
| `question:finish` | S→C | `PATCH .../finish` 與 `POST /api/teacher/settle`（逐題） | 學生端鎖定作答頁 |
| `session:kicked` | S→C | 同學號重新登入 | 學生被踢出 |
| `session:expired` | S→C | 60 秒掃描 | 學生 session 過期推播 |

---

## io 存取方式（settle.js）

```js
// src/routes/settle.js
const io = req.app.get('io'); // 與 questions.js 相同模式
io.emit('settle:published', { results }); // 廣播所有用戶

// 教師 room 專用推送（answersBatchService.js 中）
io.to('teacher:room').emit('answers:batch', payload);
```
