# Research: 結果顯示與即時同步

**Branch**: `004-result-display-sync` | **Date**: 2026-11-29

本功能的技術棧與架構已由使用者明確指定（Node.js / Express 4 / Socket.IO 4 / in-memory / node:test），無需評估替代方案。以下僅記錄設計決策與理由，供實作階段直接參考。

---

## 決策 1：教師 Socket.IO Room

**Decision**: 修改 `src/server.js` 的 `io.use()` 中介層，同時接受 `role === 'teacher'` 的 session；在 `io.on('connection')` 內根據 `socket.data.role` 分流：教師加入 `'teacher:room'`，學生走現有邏輯（不加入 teacher:room）。

**Rationale**:
- 目前 `io.use()` 只允許學生（`role === 'student'`）；若不修改，教師無法取得 Socket.IO 連線，`answers:batch` 無法推送。
- 修改方式：**只在現有 `io.use()` 中新增教師分支**（`if (s.role === 'teacher') { ... return next(); }`），其餘學生邏輯不變。
- Socket.IO Room 是最簡的過濾機制：`io.to('teacher:room').emit(...)` 自然確保只有加入 room 的教師 socket 收到事件，學生 socket 不受影響。
- 教師 socket 不加入 `socketsStore`（該 Map 僅供學生踢除與過期偵測），不影響現有邏輯。

**Alternatives considered**:
- 獨立 Socket.IO namespace（`/teacher`）：需同時維護兩個命名空間的認證與錯誤處理，複雜度過高。
- HTTP Long-polling（教師側）：無法達到 300 ms 低延遲批次推送的需求。

---

## 決策 2：answers:batch 計時器管理

**Decision**: 新增 `src/services/answersBatchService.js`，維護一個 `Map<questionNumber, {timer, lastAnswerCount}>` 的 per-question 計時器（`setInterval` 300 ms）。

啟動時機：`GET /api/teacher/questions/:qn/answers` 被呼叫，且題目狀態為 `OPEN`，且該題尚無計時器。
停止時機：呼叫 `stop(questionNumber)` 或 `stopAll()`，分別由以下時機觸發：
- `PATCH /api/teacher/questions/:qn/finish` → `stop(qn)`
- `POST /api/teacher/settle` 自動停止所有 OPEN 題目之後 → `stopAll()`

**Rationale**:
- 計時器需存取 `io`、`answersStore`、`rankingModule`；集中在 service 模組可讓呼叫方（routes）保持薄層。
- 只在有新回答時才推送（比較已有判定時間的回答筆數與 `lastAdjudicatedCount`），避免無效流量。
- `timer.unref()` 防止計時器阻擋 Node.js 在測試後結束。

**Alternatives considered**:
- 前端輪詢：違反 spec FR-009 的「伺服器推送」定義，且增加不必要的 HTTP 請求。
- 每筆回答到達時立即推送：違反 FR-009「批次更新」策略，高頻時卡頓。

---

## 決策 3：localStorage 草稿鍵值設計

**Decision**: 鍵格式 `draft:{studentId}:{questionNumber}`，值為 JSON 字串（`string[]`，每個作答格一個元素）。

清除時機：
1. POST /api/student/answers 收到 `result: 'RECEIVED'` 後
2. 收到 `question:finish` 且題號吻合時

回填時機：作答頁 (`answer.html`) 載入後、GET /api/student/questions 確認題目仍 `OPEN` 且 `NOT_ANSWERED` 時，從 localStorage 讀取並填入輸入框。

**Rationale**:
- 鍵包含 `studentId` 避免多學生共用同一瀏覽器時互相覆蓋。
- 值只儲存純文字陣列（非完整 Answer 物件），最小化 localStorage 儲存量。
- 讀取失敗（私密視窗、Storage 已滿）使用 try/catch 靜默降級，不阻礙作答流程。

---

## 決策 4：GET /api/student/questions 回傳 publishedResults

**Decision**: 在現有 `GET /api/student/questions` 的回應中加入選用欄位 `publishedResults`（陣列，只有在 `activityPhase.getPublished().length > 0` 時才附上）。每筆元素：
```json
{
  "questionNumber": "1",
  "first": { "studentId": "S001", "group": 3 } | null,
  "myGroupWon": true | false
}
```
`myGroupWon` = `first !== null && first.group === studentGroup`。

**Rationale**:
- 沿用現有端點，不新增 `GET /api/student/state` 路由（已從圖表移除），減少路由數量。
- 學生重新整理時只呼叫一個 API 即可同時取得題目狀態與已公布的結果，符合 FR-018 全量快照要求。
- 未結算時 `publishedResults` 欄位不出現，確保結算前絕對不洩漏排名資訊（FR-015、FR-016）。

---

## 決策 5：settleRoute 與 io 存取

**Decision**: `src/routes/settle.js` 透過 `req.app.get('io')` 取得 Socket.IO 實例，與 `questions.js` 相同模式，並在 `server.js` 中 `app.use(settleRouter)`。

**Rationale**: 避免 `require()` 循環依賴（settle.js → server.js → settle.js）；`app.set('io', io)` 已在 server.js 中完成，沿用即可。

---

## 決策 6：PATCH open-all 錯誤情境

**Decision**: 若目前沒有任何 `CLOSED` 題目，回傳 `200 { ok: true, opened: 0 }`（非錯誤）。若有任何題目在 `updateStatus` 拋出例外（理論上不可能，因為只對 CLOSED 題目呼叫），跳過該題並繼續。

**Rationale**: 操作語意為「盡力開放所有可開放的題目」，空操作不應視為錯誤。

---

## 決策 7：測試中 activityPhase 狀態重置

**Decision**: `activityPhase.js` 匯出 `reset()` 供測試用；正式路由中不呼叫 `reset()`（結算後不清除已公布記錄，FR-014）。

**Rationale**: 測試間需要隔離狀態；`reset()` 以 JSDoc 標注「僅測試用」。
