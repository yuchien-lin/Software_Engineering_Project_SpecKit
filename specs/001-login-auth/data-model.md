# 資料模型：登入驗證

**藍圖來源**: diagrams/001/001-class.puml

---

## 實體一覽

### 教師憑證設定（系統設定，非應用程式資料）

**儲存位置**：環境變數（`.env`）；應用程式啟動時讀入記憶體，不寫入任何資料結構。

| 欄位 | 型別 | 說明 |
|------|------|------|
| TEACHER_ACCOUNT | 字串 | 教師帳號；從環境變數讀取 |
| TEACHER_PASSWORD | 字串 | 教師密碼；從環境變數讀取；任何情況下不得記錄至 log |
| SESSION_SECRET | 字串 | express-session 密鑰；從環境變數讀取 |

**驗證規則**：
- 三個值在伺服器啟動時 MUST 存在，任一缺失則拒絕啟動並輸出錯誤訊息（不含值本身）

---

### Student（學生）

**儲存位置**：伺服器記憶體（Map，以學號為 key）

| 欄位 | 型別 | 驗證規則 |
|------|------|---------|
| studentId | string | 不可空白；長度上限 10 個字元 |
| group | number (正整數) | 必須 ≥ 1；非整數、0、負數均拒絕 |
| connectionStatus | enum | `'waiting'` \| `'answering'` \| `'offline'`（`answering` 目前尚未實作，由後續子功能處理） |
| firstLoginAt | Date | 首次建立學生紀錄時設定 |

**狀態轉換**：
- 學生首次登入 → `waiting`
- Socket.IO 斷線（關閉分頁）→ `offline`
- Socket.IO 重新連線 → `waiting`
- 題目開放（後續子功能定義）→ `answering`（目前尚未實作，由後續子功能處理）

**唯一性規則**：studentId 為唯一識別碼；同一 studentId 重新登入時不建立新紀錄，更新連線狀態並踢除舊 Session。

---

### Session（伺服器端）

**儲存位置**：express-session MemoryStore（伺服器記憶體）

| 欄位 | 型別 | 說明 |
|------|------|------|
| sessionId | string | 由 express-session 自動產生；透過 HttpOnly Cookie 傳遞 |
| userId | string | 教師帳號 或 學生學號 |
| role | enum | `'teacher'` \| `'student'` |
| expiresAt | Date | 建立時計算：`Date.now() + 4 * 3600 * 1000` |

**到期規則**：
- Session 資料中儲存 `expiresAt = Date.now() + 4 小時`（`createdAt` 不另存），到期判斷由存取控制中介層在伺服器端執行
- Cookie 的 `maxAge` 設為 24 小時（長於 Session 實際有效期），確保 Cookie 不會比 Session 更早消失
- 存取控制中介層依此區分三種情況：
  - Cookie 不存在 / Session 資料不存在 → 「未登入」→ 導向登入頁
  - Session 資料存在但 `now > expiresAt` → 「登入已過期，請重新登入」→ 顯示訊息並導向登入頁
  - Session 資料存在且 `now ≤ expiresAt` → 允許存取

**踢除規則**：
- 同一 studentId 再次登入時，呼叫 `sessionManager.destroyByUserId(sessionStore, studentId)` 使所有既有 Session 失效
- 教師登出時，只使教師自身的 Session 失效，不影響學生 Session

---

### 作答紀錄（由後續子功能定義）

**此子功能僅需確保**：學生重新連線時不刪除已存在的作答紀錄（Student Map 中的 studentId key 保留原資料）。

---

## 記憶體資料結構（Node.js）

```js
// 學生狀態 Map（伺服器記憶體）
// key: studentId (string)
// value: StudentRecord
const students = new Map();
// StudentRecord = { studentId, group, connectionStatus, firstLoginAt }

// Session Store 由 express-session MemoryStore 管理，無需手動維護
```

---

## 驗證規則彙整

### 學號（studentId）
- 不可空白（trim 後長度 > 0）
- 長度 ≤ 10 個字元（以 JavaScript `str.length` 計算）
- 型別：字串（無格式限制）

### 組別（group）
- 型別：數字
- 必須為整數（`Number.isInteger(group)` 為 true）
- 必須 ≥ 1

### 教師帳號/密碼
- 兩欄位均不可空白（前端驗證）
- 後端使用 `crypto.timingSafeEqual` 比對，防止時序攻擊
- 錯誤訊息統一為「帳號或密碼錯誤」，不分辨哪個欄位錯誤
