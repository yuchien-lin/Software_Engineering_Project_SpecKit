# API Contract: POST /api/teacher/write-back

**Branch**: `005-write-back-sheet` | **Date**: 2026-11-29

## 端點

```
POST /api/teacher/write-back
```

## 認證

需要教師 Session（`requireTeacher` middleware）。未登入或非教師身份時回傳 403。

## 請求

**Headers**：
```
Content-Type: 不需要（無 request body）
Cookie: <teacher session cookie>
```

**Body**：無

## 回應

### 成功（200 OK）

```json
{
  "ok": true,
  "writtenCount": 3
}
```

| 欄位 | 型別 | 說明 |
|------|------|------|
| `ok` | `boolean` | 固定為 `true` |
| `writtenCount` | `number` | 實際寫入的題目數（有第一名的已公布題目數，題組算一題） |

### 無可寫入資料（200 OK，writtenCount 為 0）

已公布題目全部沒有第一名時，不呼叫 Google API，直接回傳：

```json
{
  "ok": true,
  "writtenCount": 0
}
```

### 前置檢查失敗（400 Bad Request）

**尚未匯入學習單**（`getWorksheetId()` 回傳 null）：
```json
{
  "ok": false,
  "error": "尚未匯入學習單"
}
```

**沒有已公布題目**（`getPublished()` 回傳空陣列）：
```json
{
  "ok": false,
  "error": "沒有可寫回的題目"
}
```

### 認證失敗（403 Forbidden）

由 `requireTeacher` middleware 處理，非本路由直接回傳。

### Google API 錯誤（502 Bad Gateway）

所有 Google API 相關錯誤一律回傳 502：

| 錯誤狀況 | `error` 欄位值 |
|---------|---------------|
| Google 403 | `"沒有編輯權限"` |
| Google 404 | `"找不到學習單"` |
| Google 429 | `"寫入請求過於頻繁，請稍後再試"` |
| 其他 Google 4xx | `"寫入失敗，請稍後再試"` |
| 非 4xx（重試耗盡） | `"無法連線至雲端服務，請稍後再試"` |

```json
{
  "ok": false,
  "error": "<上表訊息>"
}
```

## 行為說明

1. `requireTeacher` 驗證 Session
2. `getWorksheetId()` 為 null → 立即回 400
3. `WriteBackQueue.enqueue(task)` — 若有進行中的寫入，本次請求等待
4. `getPublished()` 為空 → 回 400（並通知佇列換下一個，finally）
5. `writeBackService.buildPayload(publishedQns)` 組裝寫入資料
   - 寫入格式：第一個作答格為「【學號_組別】：答案」，其餘小題作答格只寫答案文字；group 為空時格式為「【學號】：答案」
   - 若所有題目都沒有第一名（entries 為空）→ 不建立 sheetsWriteClient，直接回 200 `{ok:true, writtenCount:0}`（並通知佇列換下一個，finally）
6. `createSheetsWriteClient(keyPath)` 建立讀寫 client
7. `writeBackService.execute(spreadsheetId, entries, sheetsWriteClient)` — 批次寫入
8. 無論成功或失敗，finally 通知佇列換下一個任務
9. 成功 → 200；Google 錯誤 → 502

## 並發行為

寫入進行中收到新請求時，新請求**等待**（不回 409）。前端按鈕在寫入中停用，但直接 API 呼叫可觸發排隊。
