# Research: 寫回 Google Sheet

**Branch**: `005-write-back-sheet` | **Date**: 2026-11-29

## 決策摘要

### 1. WriteBackQueue 實作方式

**決策**：使用 Promise 鏈（`this._chain`）實作循序佇列

**理由**：
- 最簡單的 in-memory 循序佇列實作，不需額外套件
- `enqueue(task)` 把 task 追加到 `_chain` 末端，回傳一個 Promise；當前一個 task 完成後，才呼叫本次 task
- `isWriting()` 回傳 `_writing` 旗標（task 開始執行時設為 true，finally 設為 false）
- `reset()` 把 `_chain` 重設為 `Promise.resolve()`，`_writing` 設為 false

**替代方案排除**：使用陣列 + setImmediate 更複雜；使用 async-mutex 套件違反「不新增套件」限制。

```js
// 概念結構
let _chain = Promise.resolve();
let _writing = false;

function enqueue(task) {
  const result = _chain.then(() => {
    _writing = true;
    return task();
  }).finally(() => {
    _writing = false;
  });
  _chain = result.catch(() => {});   // 防止 unhandled rejection 傳播到佇列本身
  return result;                      // 呼叫方 await 此 Promise 以取得結果或捕捉錯誤
}
```

### 2. createSheetsWriteClient scope

**決策**：scope 設為 `'https://www.googleapis.com/auth/spreadsheets'`（讀寫）

**理由**：
- `spreadsheets` scope 允許讀取與寫入 Sheets，是 `batchUpdate` 所需的最小 scope
- 與現有 `createSheetsClient` 結構完全相同，只更換 scopes
- 金鑰路徑來自 `config.googleKeyPath`（與現有一致）

### 3. batchUpdate 呼叫格式

**決策**：使用 `spreadsheets.values.batchUpdate`，`valueInputOption: 'RAW'`

**理由**：
- `RAW` 不解析公式，直接寫入文字，符合答案為純文字的場景
- 一次送出所有 CellWriteEntry，原子性（全成功或全失敗）
- `data` 為 `[{range, values: [[text]]}]` 陣列；`buildPayload` 負責組出寫入文字：該題 `answerCells` 的第一個元素（索引 0）寫入「【學號_組別】：答案」，其餘元素只寫答案文字；group 為空時格式為「【學號】：答案」

```js
sheetsWriteClient.spreadsheets.values.batchUpdate({
  spreadsheetId,
  requestBody: {
    valueInputOption: 'RAW',
    data: entries.map(e => ({ range: e.range, values: e.values })),
  },
});
```

**writtenCount 語義**：回傳有第一名的已公布題目數，題組算一題（與控制台「已寫入 N 題」一致）。若 `buildPayload` 回傳空陣列（所有題目均無第一名），不建立 sheetsWriteClient，不呼叫 Google，直接回 `writtenCount: 0`。

### 4. toCellNotation 欄號轉換

**決策**：支援超過 Z 的欄號（AA、AB…）

**理由**：
- Google Sheets 欄位可超過 26 欄（Z 之後為 AA）
- 轉換算法：類似 26 進位，但無 0（A=1, Z=26, AA=27）

```js
function toCellNotation(rowIndex, columnIndex) {
  let col = '';
  let n = columnIndex + 1;         // 轉為 1-based
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return `${col}${rowIndex + 1}`;  // 列轉為 1-based
}
```

### 5. findPlaceholders 實作

**決策**：直接在 `values`（二維陣列，尚未 expandMerges）中掃描，regex `/^q(\d+)(?:-(\d+))?$/i`

**理由**：
- 佔位符必須在合併前的原始值中判斷，確保每個儲存格值唯一
- 先 `.trim()` 再比對，不分大小寫
- 回傳 `PlaceholderMap`：`Map<string, { rowIndex, columnIndex }>`，key 為正規化後的佔位符（如 `'q1'`、`'q1-1'`，小寫）

**FR-025 錯誤條件**：
1. 同一個 key 出現兩次 → `throw new Error('學習單格式錯誤：佔位符 [q1] 重複出現')`
2. 同一題號同時有單題（`q1`）與小題（`q1-1`）→ `throw new Error('學習單格式錯誤：第 1 題同時有單題（q1）與小題（q1-1）佔位符')`

### 6. parseByPlaceholders 輸出格式

**決策**：輸出 `Question[]`，格式與表頭模式完全相同

| 欄位 | 表頭模式 | 佔位符模式 |
|------|----------|------------|
| `questionNumber` | `'1'`、`'2'` | `'1'`、`'2'`（從 `q1` 取數字） |
| `answerCells[].subLabel` | `''`（單題）、`'(1)'`（小題） | `''`（`q1`）、`'(1)'`（`q1-1`） |
| `answerCells[].rowIndex` | 0-based | 0-based（儲存格的 rowIndex） |
| `answerCells[].columnIndex` | 0-based | 0-based（儲存格的 columnIndex） |

排序：題號依數字遞增，同一題的小題依小題號數字遞增。

### 7. 測試策略

**決策**：仿照 `test/importClear.test.js` 以 `require.cache` 替換 sheetsService，或直接注入假 client

**理由**：
- WriteBackQueue 為純 JS 模組，可直接單元測試（無依賴）
- writeBackService 接受 `sheetsWriteClient` 參數，可注入假 client（不需 require.cache）
- WriteBackRoute 整合測試需替換整個 sheetsService（同 importClear 模式）
- findPlaceholders／parseByPlaceholders 為純函式，直接 unit test

### 8. console.html 訊息顯示

**決策**：使用 `textContent` 設定訊息，與現有 console.html 模式一致

**訊息狀態**：
- 寫入中：`'寫入中…'`，按鈕停用
- 成功：`'完成，已寫入 N 題'`（持續顯示直到下次操作）
- 失敗：`'失敗：<error>'`，按鈕恢復

## 無待釐清事項

所有技術決策均可從現有程式碼直接推導，或已在 spec clarify 階段確認：
- WriteBackQueue 語義（循序，不 409）：clarify Q1 ✅
- WriteBackJob 為概念（無實作欄位）：clarify Q2 ✅
- FR-025 錯誤訊息格式：clarify Q3 ✅
