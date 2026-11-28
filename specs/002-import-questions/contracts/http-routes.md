# HTTP API Contracts: 匯入題目與題目開關

**Branch**: `002-question-import` | **Date**: 2026-11-28
**Auth**: 所有端點均需有效教師 Session（`requireTeacher` 中介層）；未授權時回傳 `302 → /teacher/login` 或 `403`（取決於來源，參見 001 `accessControl.js`）。

---

## GET `/api/teacher/worksheets`

**說明**: 列出雲端資料夾中的所有學習單。

**Request**: 無 body

**Response 200**:
```json
{
  "ok": true,
  "worksheets": [
    { "id": "1AbCdEfG...", "name": "第一單元學習單" },
    { "id": "2XyZwVuT...", "name": "第二單元學習單" }
  ]
}
```

**Response 403**（服務帳戶無讀取權限，`err.status === 403`）:
```json
{ "ok": false, "error": "無法讀取雲端資料夾，請確認服務帳戶已取得存取權限" }
```

**Response 500**（其他所有 service 層錯誤，含以下情境）:
- 環境變數未設定雲端資料夾位置：`{ "ok": false, "error": "尚未設定雲端資料夾，請聯絡系統管理員設定環境變數" }`
- 資料夾 ID 錯誤或服務帳戶無讀取權限（403/404）：`{ "ok": false, "error": "無法讀取雲端資料夾，請確認資料夾 ID 正確且服務帳戶已取得存取權限" }`
- 資料夾中沒有學習單：`{ "ok": false, "error": "資料夾中沒有可用的學習單" }`
- 連線失敗重試 2 次後仍失敗：`{ "ok": false, "error": "無法連線至雲端服務，請稍後再試" }`

> **實作說明**：路由的 catch 以 `err.status ?? err.code === 403` 判斷 403，其餘一律回傳 500。`listWorksheets` 在捕捉到 403/404 時拋出新 Error（無 status/code），故資料夾錯誤以 500 回傳，訊息仍為繁體中文。

---

## POST `/api/teacher/import`

**說明**: 匯入學習單（從資料夾清單選取，或直接貼上連結）。若有任何題目「開放中」則拒絕。

**Request body**（二選一）:
```json
{ "spreadsheetId": "1AbCdEfG..." }
```
或
```json
{ "url": "https://docs.google.com/spreadsheets/d/1AbCdEfG.../edit" }
```

**Response 200**:
```json
{
  "ok": true,
  "questions": [
    {
      "questionNumber": "1",
      "status": "CLOSED",
      "answerCells": [
        { "rowIndex": 1, "columnIndex": 3, "subLabel": "" }
      ]
    },
    {
      "questionNumber": "2",
      "status": "CLOSED",
      "answerCells": [
        { "rowIndex": 2, "columnIndex": 3, "subLabel": "(1)" },
        { "rowIndex": 3, "columnIndex": 3, "subLabel": "(2)" }
      ]
    }
  ]
}
```

**Response 400**（格式錯誤 / 缺少必要欄位）:
```json
{ "ok": false, "error": "連結格式有誤，請貼上有效的 Google Sheets 連結" }
```

**Response 409**（有題目開放中，不能重新匯入）:
```json
{ "ok": false, "error": "有題目正在開放中，請先停止所有開放中的題目後再重新匯入" }
```

**Response 403**（無讀取權限）:
```json
{ "ok": false, "error": "無法讀取學習單，請確認服務帳戶已取得試算表存取權限" }
```

**Response 422**（找不到題號欄）:
```json
{ "ok": false, "error": "找不到題號欄，請確認學習單格式正確" }
```

**Response 422**（找不到作答欄）:
```json
{ "ok": false, "error": "找不到作答欄，請確認學習單格式正確" }
```

**Response 422**（無任何題目）:
```json
{ "ok": false, "error": "學習單中沒有任何題目" }
```

**Response 500**（服務不可用）:
```json
{ "ok": false, "error": "無法連線至雲端服務，請稍後再試" }
```

---

## GET `/api/teacher/questions`

**說明**: 取得目前已匯入的題目列表與狀態。

**Response 200**（已匯入）:
```json
{
  "ok": true,
  "worksheetId": "1AbCdEfG...",
  "questions": [
    { "questionNumber": "1", "status": "CLOSED", "answerCells": [...] },
    { "questionNumber": "2", "status": "OPEN",   "answerCells": [...] }
  ]
}
```

**Response 200**（尚未匯入）:
```json
{ "ok": true, "worksheetId": null, "questions": [] }
```

---

## PATCH `/api/teacher/questions/:questionNumber/open`

**說明**: 開放指定題目（`CLOSED → OPEN`）。

**Path param**: `questionNumber` — 題號字串（如 `"1"`、`"2"`）

**Response 200**:
```json
{ "ok": true, "questionNumber": "1", "status": "OPEN" }
```

**Response 404**（題號不存在）:
```json
{ "ok": false, "error": "找不到指定題目" }
```

**Response 409**（狀態不合法，如 `FINISHED → OPEN`）:
```json
{ "ok": false, "error": "此題已結束，無法重新開放" }
```

**Response 409**（狀態不合法，如 `OPEN → OPEN`）:
```json
{ "ok": false, "error": "此題目前已開放中" }
```

---

## PATCH `/api/teacher/questions/:questionNumber/finish`

**說明**: 結束指定題目（`OPEN → FINISHED`）。

**Path param**: `questionNumber` — 題號字串

**Response 200**:
```json
{ "ok": true, "questionNumber": "1", "status": "FINISHED" }
```

**Response 404**（題號不存在）:
```json
{ "ok": false, "error": "找不到指定題目" }
```

**Response 409**（狀態不合法，如 `CLOSED → FINISHED`）:
```json
{ "ok": false, "error": "此題尚未開放，無法直接結束" }
```

**Response 409**（已是 `FINISHED`）:
```json
{ "ok": false, "error": "此題已結束" }
```

---

## 通用錯誤

**Response 403**（非教師身分呼叫上述任一端點，`requireTeacher` 中介層）:
- 若為頁面請求：`302 → /teacher/login`
- 若為 API 請求（路徑以 `/api/` 開頭）：
  - 未登入（無 Session / 無 userId）：`403 { "ok": false, "error": "請先登入" }`
  - 學生角色：`403 { "ok": false, "error": "權限不足" }`（`send` 純文字，非 JSON）
  - Session 過期：`403 { "ok": false, "error": "登入已過期" }`

> **實作說明**：`requireTeacher` 對 API 路徑統一回傳 **403**（不回傳 401 也不 redirect）；頁面請求（非 `/api/` 路徑）仍做 302 redirect。
