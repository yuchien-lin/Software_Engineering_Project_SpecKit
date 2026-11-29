# Data Model: 寫回 Google Sheet

**Branch**: `005-write-back-sheet` | **Date**: 2026-11-29

## 新增 Entity

### WriteBackQueue（模組，`src/store/writeBackQueue.js`）

循序寫入佇列，確保同一時間只有一個寫入任務在執行。

| 欄位 | 型別 | 說明 |
|------|------|------|
| `_chain` | `Promise` | 目前佇列鏈末端，初始為 `Promise.resolve()` |
| `_writing` | `boolean` | 是否有任務正在執行中 |

**方法**：

| 方法 | 簽名 | 說明 |
|------|------|------|
| `enqueue` | `(task: () => Promise) => Promise` | 將 task 追加到佇列末端，回傳一個 Promise（resolve/reject 對應 task 的結果） |
| `isWriting` | `() => boolean` | 是否有任務正在執行中 |
| `reset` | `() => void` | 清空佇列，重設狀態（用於測試或重新匯入） |

**生命週期**：task 開始執行前設 `_writing = true`，finally 設 `_writing = false`；若前一個 task 失敗，下一個 task 仍會執行。

---

### CellWriteEntry（`writeBackService` 內部型別）

單一儲存格寫入資料，對應 Google Sheets batchUpdate 的一筆資料。

| 欄位 | 型別 | 說明 |
|------|------|------|
| `range` | `string` | 儲存格 A1 標記法（不含工作表名稱，例如 `"D6"`） |
| `values` | `string[][]` | 要寫入的值，格式為 `[[text]]`（單格）；第一個作答格的 text 為「【學號_組別】：答案」，其餘小題作答格的 text 只含答案文字 |

---

### PlaceholderMap（`worksheetParser` 內部型別）

`findPlaceholders` 的回傳型別，記錄佔位符位置。

| 欄位 | 型別 | 說明 |
|------|------|------|
| key | `string` | 正規化佔位符，小寫（例如 `'q1'`、`'q1-1'`） |
| value.rowIndex | `number` | 0-based 列索引 |
| value.columnIndex | `number` | 0-based 欄索引 |

實作為 `Map<string, { rowIndex: number, columnIndex: number }>`。

---

## 修改 Entity

### Question（`src/store/questions.js`，現有）

新增佔位符解析後，`answerCells` 的來源可能是佔位符（而非表頭）。資料結構不變，`subLabel` 規則一致：

| 解析模式 | `questionNumber` | `subLabel` |
|----------|-----------------|------------|
| 佔位符 `q2` | `'2'` | `''`（空字串，表示單題） |
| 佔位符 `q2-1` | `'2'` | `'(1)'` |
| 表頭模式（現有） | `'2'` | `''` 或 `'(1)'` |

---

## 現有 Entity（本功能使用）

### Answer（`src/store/answers.js`）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `questionNumber` | `string` | 題號 |
| `content.entries` | `AnswerEntry[]` | 各小題答案 |
| `content.entries[].subLabel` | `string` | 小題標記（如 `'(1)'`，單題為 `''`） |
| `content.entries[].text` | `string` | 答案文字 |

`writeBackService` 以 `subLabel` 對應 `answerCells[].subLabel` 決定要寫入哪個儲存格。

### Question（`src/store/questions.js`）

| 欄位 | 說明 |
|------|------|
| `questionNumber` | 題號字串（如 `'1'`） |
| `answerCells` | `{ rowIndex, columnIndex, subLabel }[]` |

### AnswerCell

| 欄位 | 型別 | 說明 |
|------|------|------|
| `rowIndex` | `number` | 0-based 列索引 |
| `columnIndex` | `number` | 0-based 欄索引 |
| `subLabel` | `string` | 小題標記（`''` 表示單題） |

---

## 狀態轉換

### 寫入任務生命週期

```
[等待中] → enqueue(task) 被呼叫，task 追加到佇列
     ↓     前一個 task 完成後
[執行中] → task() 開始，isWriting() = true
     ↓     batchUpdate 完成或失敗
[完成/失敗] → isWriting() = false，佇列通知下一個 task
```

### 匯入後佔位符解析流程

```
parseWorksheet()
  → spreadsheets.values.get（取原始 values）
  → spreadsheets.get（取 merges）
  → findPlaceholders(values)
      ├─ 找到佔位符 → parseByPlaceholders(placeholders) → Question[]
      └─ 無佔位符 → expandMerges → findHeaderRow → parseQuestions → Question[]
```
