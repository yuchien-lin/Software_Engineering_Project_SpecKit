# Socket.IO 事件合約

**藍圖來源**: diagrams/001/001-component.puml（Socket.IO server）

---

## 命名空間

預設命名空間 `/`（無分割命名空間）

---

## 連線時驗證（握手階段）

學生等待畫面於頁面載入後建立 Socket.IO 連線。伺服器在 `io.use` 中介層於**握手時**驗證 Session：

- Session 有效且角色=學生 → 允許連線；將 `studentId` 附加至 `socket.data.studentId`；更新 `connectionStatus = 'waiting'`
- Session 無效或角色非學生 → 拒絕連線（`next(new Error('未授權'))`），連線不建立

---

## 伺服器 → 客戶端（Server-to-Client）事件

### `session:kicked`

**觸發時機**：同一學號從第二個裝置登入，使舊 Session 失效時向舊 Socket 發送。

**Payload**:
```json
{ "reason": "此帳號已從其他裝置登入" }
```

**前端行為**：顯示訊息後重新導向至 `/student/login`。

---

### `session:expired`

**觸發時機**：`server.js` 每 60 秒掃描 `sockets.js` 中所有已連線的 socket，若對應 Session 已消失或 `Date.now() > expiresAt`，則向該 socket 發送此事件後斷線。

**Payload**:
```json
{ "reason": "登入已過期，請重新登入" }
```

**前端行為**：顯示訊息後重新導向至 `/student/login`。

---

### `question:open`

**觸發時機**：教師開放題目（由後續子功能 003 定義；本子功能僅建立監聽框架）。

**Payload**（003 實作後）:
```json
{ "questionNumber": "string" }
```

> ⚠️ 本子功能 001 的框架程式中 payload 為 `{ "questionId": number }`，於子功能 003 實作時已改為 `{ "questionNumber": string }`。

**前端行為**：自動跳轉至作答畫面（由子功能 003 實作）。

---

## 客戶端 → 伺服器（Client-to-Server）事件

本子功能中學生端不主動發送事件；僅監聽伺服器推播。

---

## 斷線處理（FR-018）

**事件**：`disconnect`

**伺服器行為**：
- 依 `socket.data.studentId` 查找對應學生紀錄
- 更新 `connectionStatus = 'offline'`
- Session 保留至 4 小時到期，不主動刪除
