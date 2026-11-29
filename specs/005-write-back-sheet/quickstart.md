# Quickstart 驗證指南: 寫回 Google Sheet

**Branch**: `005-write-back-sheet` | **Date**: 2026-11-29

## 前置條件

- Node.js 已安裝
- 專案依賴已安裝：`npm install`
- 環境變數（測試使用假值，不需真實 Google 憑證）

## 執行測試

### 全套測試（含既有測試）

```powershell
npm test
```

預期輸出：所有測試通過，無失敗。

### 只執行寫回相關測試

```powershell
node --test test/writeBack.test.js
```

### 只執行佔位符相關測試

```powershell
node --test test/worksheetParser.test.js
```

## 測試涵蓋的驗證場景

### WriteBackQueue

| 場景 | 預期行為 |
|------|----------|
| `enqueue` 一個任務 | 立即執行，回傳 Promise resolve |
| 寫入中 `enqueue` 第二個任務 | 等待第一個完成後再執行 |
| 第一個任務失敗 | 第二個任務仍執行 |
| `isWriting()` | 任務執行中回 `true`，完成後回 `false` |
| `reset()` | 清空佇列，`isWriting()` 回 `false` |

### writeBackService

| 場景 | 預期行為 |
|------|----------|
| 單題答案 | `buildPayload` 產生一筆資料，range 為正確 A1 標記，values 為 `[['【學號_組別】：答案']]` |
| 題組答案（兩小題）| 依 `subLabel` 對應，產生兩筆資料；第一筆 values 為 `[['【學號_組別】：答案甲']]`，第二筆為 `[['答案乙']]` |
| 無第一名的題目 | 不產生資料（skip） |
| `toCellNotation(0, 0)` | `'A1'` |
| `toCellNotation(0, 25)` | `'Z1'` |
| `toCellNotation(0, 26)` | `'AA1'` |
| `execute` 呼叫假 sheetsWriteClient | `batchUpdate` 被呼叫，`valueInputOption: 'RAW'` |
| `writtenCount` | 回傳有第一名的題目數，題組算一題 |

### POST /api/teacher/write-back（整合測試）

| 場景 | 預期回應 |
|------|---------|
| 未登入 | 403 |
| 學習單未匯入 | 400 `"尚未匯入學習單"` |
| 無已公布題目 | 400 `"沒有可寫回的題目"` |
| 已公布題目全部無第一名 | 200 `{ok:true, writtenCount:0}`（不呼叫 Google） |
| 正常寫回 | 200 `{ok:true, writtenCount:N}` |
| Google 403 | 502 `"沒有編輯權限"` |
| Google 404 | 502 `"找不到學習單"` |
| Google 429 | 502 `"寫入請求過於頻繁，請稍後再試"` |
| 其他 Google 4xx | 502 `"寫入失敗，請稍後再試"` |
| 非 4xx 重試耗盡 | 502 `"無法連線至雲端服務，請稍後再試"` |
| 並發兩次請求 | 兩個請求都成功（循序執行），無 409 |

### findPlaceholders / parseByPlaceholders

| 場景 | 預期行為 |
|------|----------|
| 找到 `q1`、`q2` | 回傳含兩個 key 的 Map |
| 找到 `q1-1`、`q1-2` | 題號 `'1'`，兩個小題 |
| `q1` 出現兩次 | throw 含 `'佔位符 [q1] 重複出現'` |
| `q1` 與 `q1-1` 同時存在 | throw 含 `'第 1 題同時有單題'` |
| 無佔位符 | 回傳空 Map，改走表頭模式 |
| 大小寫混用（`Q1`）| 與 `q1` 視為相同 |
| 前後有空白（`' q1 '`）| 去除空白後正常識別 |

## 人工驗證步驟（端對端，需真實 Google Sheet）

> 以下步驟需要有效的 service account 憑證與可編輯的 Google Sheet。  
> 環境變數設定請參考 `.env.example`。

### 測試一：佔位符模式

1. 複製 R1 單題或題組範本，在作答格輸入 `q1`、`q1-1`、`q1-2` 等佔位符
2. 設定 `.env`：`GOOGLE_SERVICE_ACCOUNT_KEY_PATH`、`GOOGLE_DRIVE_FOLDER_ID`
3. 啟動伺服器：`npm start`
4. 以教師身份登入控制台（`public/teacher/console.html`）
5. 從學習單清單選擇該 Google Sheet，按下「匯入」，確認匯入成功（使用佔位符模式）
6. 按「開始」開放題目，讓學生搶答
7. 按「停止」結束搶答
8. 按「結算」公布結果
9. 按「寫回 Google Sheet」
10. 確認回應狀態訊息顯示「完成，已寫入 N 題」
11. 開啟 Google Sheet，確認：
    - 佔位符所在格已被「【學號_組別】：答案」格式的內容取代（題組第一格含前綴，其餘小題格只有答案文字）
    - 無第一名的題目，對應格子維持原樣（佔位符不被清除）

### 測試二：表頭模式（確認回歸）

1. 複製一份沒有佔位符的 R1 範本（使用「題號」「作答」表頭格式）
2. 以同樣流程：匯入 → 開始 → 停止 → 結算 → 寫回 Google Sheet
3. 確認匯入成功（走表頭模式，現有行為未受影響）
4. 確認寫回後答案出現在正確位置

## 參考文件

- [API Contract](./contracts/write-back.md)
- [Data Model](./data-model.md)
- [Spec](./spec.md)
