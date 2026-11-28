# Socket.IO 事件合約：搶答送出與判定

**藍圖來源**: diagrams/003/003-component.puml、diagrams/003/003-sequence.puml

**基礎合約**：沿用 `specs/001-login-auth/contracts/socketio-events.md` 定義的命名空間（預設 `/`）與連線驗證機制。

---

## 伺服器 → 客戶端（Server-to-Client）新增事件

### `question:open`

**觸發時機**：教師呼叫 `PATCH /api/teacher/questions/:questionNumber/open` 成功後，`questions.js` 路由對所有已連線學生 socket 廣播。

> ⚠️ 本事件名稱與 001 合約一致（001 已定義但未實作推送）；003 補充實作推送邏輯，需修改 `src/routes/questions.js`。001 等待畫面已監聽此事件並自動跳轉至題目選單頁。

**Payload**:
```json
{ "questionNumber": "1" }
```

**前端行為**：
- 若在等待畫面（`/student/waiting`）→ 自動跳轉至題目選單頁（`/student/questions`）
- 若在題目選單頁 → 更新對應按鈕狀態為「可作答」（若本學生尚未送出）
- 若在作答頁（其他題目）→ 不打斷，僅更新選單頁快取狀態

---

### `question:finish`

**觸發時機**：教師呼叫 `PATCH /api/teacher/questions/:questionNumber/finish` 成功後，`questions.js` 路由對所有已連線學生 socket 廣播。

> ⚠️ 此為 003 新增事件；需修改 `src/routes/questions.js`。

**Payload**:
```json
{ "questionNumber": "1" }
```

**前端行為**：
- 若在題目選單頁 → 更新對應按鈕狀態為「已截止」
- 若在作答頁且題號吻合，且尚未送出 → 立即顯示「已截止」並鎖定所有輸入框與「搶答！」按鈕（FR-027）
- 若在作答頁且題號吻合，已顯示「傳送中」→ 繼續等待伺服器回覆，收到後顯示對應狀態

---

## io 存取方式

`questions.js` 路由透過 `req.app.get('io')` 取得 Socket.IO `io` 實例（需在 `server.js` 中 `app.set('io', io)`），避免 `require()` 循環依賴。

廣播範例（`questions.js` 中）：

```js
const io = req.app.get('io');
io.emit('question:open', { questionNumber: req.params.questionNumber });
```

---

## 沿用事件（001 已定義，003 無需修改）

| 事件 | 方向 | 說明 |
|------|------|------|
| `session:kicked` | S→C | 同一學號從其他裝置登入 |
| `session:expired` | S→C | Session 過期推播 |
| `disconnect` | C→S（系統） | 學生關閉分頁；更新 connectionStatus = 'offline' |
