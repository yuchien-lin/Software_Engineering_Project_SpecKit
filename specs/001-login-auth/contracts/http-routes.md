# HTTP 路由合約

**藍圖來源**: diagrams/001/001-sequence.puml、diagrams/001/001-component.puml

---

## 教師相關路由

### POST /api/teacher/login

**用途**：教師登入

**Request Body** (JSON):
```json
{
  "account": "string",
  "password": "string"
}
```

**驗證**：
- `account`：不可空白
- `password`：不可空白

**Response**:

| 狀況 | 狀態碼 | Body |
|------|--------|------|
| 登入成功 | 200 | `{ "ok": true }` + 設定 HttpOnly Session Cookie |
| 帳號或密碼錯誤 | 401 | `{ "ok": false, "error": "帳號或密碼錯誤" }` |
| 欄位空白（後端再次驗證） | 400 | `{ "ok": false, "error": "請填寫帳號與密碼" }` |

---

### POST /api/teacher/logout

**用途**：教師登出

**驗證**：MUST 持有有效教師 Session（存取控制中介層）

**Response**:

| 狀況 | 狀態碼 | Body |
|------|--------|------|
| 登出成功 | 200 | `{ "ok": true }` + 清除 Session Cookie |
| 無有效 Session（requireTeacher 攔截） | 403 | `{ "ok": false, "error": "請先登入" }` |

---

### GET /teacher/console

**用途**：教師控制台頁面

**存取控制**（三種情境）：

| 情境 | 處理方式 |
|------|---------|
| 無 Session（未登入） | 重新導向至 `/teacher/login` |
| Session 有效但角色=學生 | 回傳 403，顯示「權限不足」 |
| Session 已超過 4 小時 | 302 重新導向至 `/teacher/login?expired=1`（登入頁偵測 query 顯示「登入已過期，請重新登入」） |
| Session 有效且角色=教師 | 回傳 200，渲染控制台頁面 |

---

## 學生相關路由

### POST /api/student/login

**用途**：學生登入或重新連線

**Request Body** (JSON):
```json
{
  "studentId": "string",
  "group": "number"
}
```

**驗證**：
- `studentId`：不可空白，長度 ≤ 10 字元
- `group`：正整數（≥ 1）

**Response**:

| 狀況 | 狀態碼 | Body |
|------|--------|------|
| 首次登入成功 | 200 | `{ "ok": true, "studentId": "...", "group": 1 }` + Session Cookie |
| 重新連線成功（同學號+同組別） | 200 | `{ "ok": true, "studentId": "...", "group": 1, "reconnected": true }` + 新 Session Cookie |
| 學號已存在且組別不符 | 409 | `{ "ok": false, "error": "此學號已登記為第 N 組，不可換組", "registeredGroup": N }` |
| 學號空白 | 400 | `{ "ok": false, "error": "請輸入學號" }` |
| 學號超過 10 字 | 400 | `{ "ok": false, "error": "學號長度不可超過 10 個字" }` |
| 組別空白 | 400 | `{ "ok": false, "error": "請輸入組別" }` |
| 組別非正整數 | 400 | `{ "ok": false, "error": "組別必須為正整數" }` |

---

### GET /student/waiting

**用途**：學生等待畫面

**存取控制**：

| 情境 | 處理方式 |
|------|---------|
| Session 有效且角色=學生 | 回傳 200，渲染等待畫面（含學號） |
| Session 無效或已過期 | 顯示「登入已過期，請重新登入」並重新導向至 `/student/login` |

---

### GET /api/student/me

**用途**：取得目前登入學生的資訊（供等待畫面顯示學號）

**驗證**：MUST 持有有效學生 Session（accessControl.requireStudent）

**Response**:

| 狀況 | 狀態碼 | Body |
|------|--------|------|
| Session 有效且角色=學生 | 200 | `{ "ok": true, "studentId": "...", "group": N }` |
| 無 Session 或 Session 過期 | 302 | 重新導向 `/student/login` 或 `/student/login?expired=1` |

---

## 靜態頁面路由

| 路徑 | 說明 |
|------|------|
| GET / | 系統首頁（HTML），無需登入，顯示「學生登入」與「教師登入」按鈕 |
| GET /teacher/login | 教師登入頁面（HTML） |
| GET /student/login | 學生登入頁面（HTML） |
