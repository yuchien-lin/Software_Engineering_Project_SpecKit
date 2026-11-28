# Data Model: 匯入題目與題目開關

**Branch**: `002-question-import` | **Date**: 2026-11-28
**Ref**: [spec.md](spec.md) | [research.md](research.md)

---

## 記憶體儲存結構

### `src/store/questions.js`

模式與 `src/store/students.js` 一致，使用 `Map` 儲存。

```
state = {
  worksheetId: String | null,   // 目前匯入的試算表 ID，null 表示尚未匯入
  questions:   Map<String, Question>  // key = questionNumber
}
```

### Question 物件

```
{
  questionNumber: String,         // 題號（例如 "1"、"2"、"3"）
  status:        'CLOSED'         // 尚未開放（預設）
                 | 'OPEN'         // 開放中
                 | 'FINISHED',    // 已結束（終態）
  answerCells:   AnswerCell[],    // 1 個（單題）或多個（題組）
}
```

### AnswerCell 物件

```
{
  rowIndex:    Number,   // 0-based，對應試算表原始列索引（已展開合併後）
  columnIndex: Number,   // 0-based，對應試算表原始欄索引
  subLabel:    String,   // 單題為 ""，題組為 "(1)"、"(2)" 等
}
```

---

## 狀態轉換規則

```
CLOSED ──[教師開始]──▶ OPEN ──[教師停止]──▶ FINISHED
                                                │
                                           （終態，不可再次轉換）
```

驗證規則：
- `CLOSED → OPEN`：合法
- `OPEN → FINISHED`：合法
- `FINISHED → OPEN`：**非法**，後端回傳 409 Conflict
- `OPEN → CLOSED`：**非法**（無此轉換）
- `CLOSED → FINISHED`：**非法**（無此轉換）

---

## 解析後的中繼資料結構

由 `worksheetParser` 解析後產出，直接寫入上方 store：

```
// parseWorksheet({ spreadsheetId, sheetsClient }) 回傳：
ParsedQuestion[]

ParsedQuestion = {
  questionNumber: String,
  answerCells: AnswerCell[]
}
```

> **實作說明**：`parseWorksheet` 直接回傳 `ParsedQuestion[]`，不包含 `worksheetId`；`worksheetId` 由路由層以 `spreadsheetId` 參數另行傳入 `store.setWorksheet(spreadsheetId, questions)`。

---

## 環境設定（唯讀，從 process.env 讀取）

| 欄位 | 環境變數 | 型別 | 說明 |
|------|----------|------|------|
| `googleKeyPath` | `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` | String | 服務帳戶 JSON 金鑰檔路徑（相對或絕對） |
| `googleFolderId` | `GOOGLE_DRIVE_FOLDER_ID` | String | Google Drive 資料夾 ID |

起動時由 `src/config.js` 驗證必要欄位存在；若缺少任一變數則 `process.exit(1)`。

---

## Google API 回傳資料的缺列／缺欄行為

`spreadsheets.values.get` 回傳的二維陣列有以下省略規則，解析時須一律將不存在的格子視為空字串 `""`：

- **列尾空白格省略**：每一列只回傳到最後一個非空格，之後的欄位不出現於陣列。例如作答格位於最右側且為空白時，該列陣列長度可能比表頭列短，不可直接以索引存取。存取任一格應改用 `row[col] ?? ""`。
- **結尾空白列省略**：表格末端的空白列可能完全不回傳，解析邏輯不可依賴「最後一列一定存在」的假設。

---

## 合併儲存格展開（Merge Expansion）

從 Google Sheets API 取得兩份資料後，在進入題目解析前先展開：

**輸入**:
- `values`: `String[][]`（`spreadsheets.values.get` 回傳的二維陣列，列為外維度；列長度不一，缺欄視為空字串）
- `merges`: 合併範圍陣列，每個元素為
  `{ startRowIndex, endRowIndex, startColumnIndex, endColumnIndex }`（皆為 0-based，end 為 exclusive）

**展開規則**:
1. 對每個合併範圍，取左上角 `values[startRowIndex][startColumnIndex]` 的值。
2. 將該值填入範圍內所有其他格子 `values[r][c]`（`startRowIndex ≤ r < endRowIndex`，`startColumnIndex ≤ c < endColumnIndex`）。
3. 展開後，二維陣列即可視為「無合併」的普通表格進行後續解析。

---

## 表頭偵測邏輯

學習單前幾列可能包含空白列或跨欄合併的標題列，表頭列不必然在第一列。

1. 逐列掃描（從第 0 列開始），對每一列掃描所有欄，找到第一列**任一欄的值包含**字串 `"題號"` 的那一列，記為 `headerRow`，該欄索引記為 `qNumCol`。
2. 在同一個 `headerRow`，掃描所有欄，找到第一個值**包含**字串 `"作答"` 的欄索引，記為 `answerStartCol`（「作答」表頭本身為合併儲存格，展開後此欄及右側鄰欄均含「作答」）。
3. 若掃描完所有列仍找不到含「題號」的列，回傳錯誤「找不到題號欄，請確認學習單格式正確」。
4. 若 `headerRow` 中找不到含「作答」的欄，回傳錯誤「找不到作答欄，請確認學習單格式正確」。

---

## 題目分組邏輯

在展開合併並偵測表頭後：

1. 從 `headerRow + 1` 列開始逐列掃描。
2. **空白列過濾**：若該列 `qNumCol` 欄為空，且 `answerStartCol` 欄（作答範圍第一格）亦為空，視為分隔空白列，跳過（不建立 AnswerCell，不重置 `currentQNum`）。
3. 若 `qNumCol` 欄有非空值，開始新題目群組，`currentQNum = row[qNumCol]`。
4. 若 `qNumCol` 欄為空且 `currentQNum` 已設定，且作答範圍內有非空格，表示此列為題組的後續小題。
5. 對每一列，確認作答格位置：
   - **題組小題列**（作答範圍第一欄的值去除前後空白後符合 `/^[(（]\d+[)）]$/` 的小題標記，同時接受半形 `(1)` 與全形 `（1）`）：  
     - `subLabel = row[answerStartCol].trim()`（標記本身所在格，去除前後空白後儲存）  
     - 作答格 = `answerStartCol + 1`（標記右側一欄），`columnIndex = answerStartCol + 1`
   - **單題列**（無小題標記，作答範圍為整個合併格）：  
     - `subLabel = ""`  
     - 作答格 = `answerStartCol`（作答合併格左上角），`columnIndex = answerStartCol`
6. 建立 `AnswerCell`：`{ rowIndex: 目前列的原始索引, columnIndex: 上述定位結果, subLabel }`。
7. 一個 `currentQNum` 下若有多個 `AnswerCell` → 題組；若只有一個 → 單題。
8. 相同 `questionNumber` 的後續列**附加** `AnswerCell` 至現有題目（不建立新題目）。
