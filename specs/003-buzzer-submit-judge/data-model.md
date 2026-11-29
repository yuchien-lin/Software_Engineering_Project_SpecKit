# 資料模型：搶答送出與判定

**藍圖來源**: diagrams/003/003-class.puml

---

## 實體一覽

### Answer（答案）

**儲存位置**：`src/store/answers.js`，以 `questionNumber` 為外鍵分群，每題一個 `Answer[]` 陣列（依 `serialNumber` 遞增排列）。

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| studentId | string | 學號；來自 Session |
| group | number | 組別；來自 Session（對應 `studentsStore` 的 `group` 欄位） |
| questionNumber | string | 題號 |
| content | AnswerContent | 答案內容（見下） |
| receivedAt | number | 毫秒收件時間（`Date.now()`），用於顯示與記錄 |
| receivedAtHr | bigint | 高精度收件時間（`process.hrtime.bigint()`，奈秒），用於精確排序 |
| serialNumber | number | 全域遞增流水號（`SerialGenerator.next()`） |
| adjudicatedAt | bigint | 判定時間；本子功能 = `receivedAtHr`（延遲為 0） |
| result | string | `'RECEIVED'` \| `'FINISHED'` \| `'INVALID'`；AnswerStore 只會存入 `'RECEIVED'`，`'FINISHED'` 與 `'INVALID'` 只作為回覆，不存入 |
| invalidReason | string\|null | 無效原因；`result !== 'INVALID'` 時為 null |
| isDuplicate | boolean | 是否為重複筆；初始值 `false`，由 QueueProcessor 在處理時設定 |

**重複送出處理**：SubmitAPI 收到有效答案（格式合法、題目開放中）時，**無論是否已有同學生同題的先前紀錄**，均以 `isDuplicate: false` 儲存至 AnswerStore 並排入 SubmitQueue，回覆 `result: "RECEIVED"`。QueueProcessor 以 `_processedSet: Set<"studentId:questionNumber">` 追蹤已計入排名的組合：
- **首次出現**（`_processedSet` 中不存在）：加入 Set，設 `answer.isDuplicate = false`，計入排名
- **重複**（`_processedSet` 中已存在）：**將該 Answer 的 `isDuplicate` 設為 `true`**，不計入排名

後續子功能查詢所有回答時，透過 `AnswerStore.getAllByQuestion(questionNumber, { excludeDuplicates: true })` 即可排除重複筆，確保同一學生同一題只出現一次。

**排序規則**：`adjudicatedAt` 由小到大；相同時 `serialNumber` 由小到大。

---

### AnswerContent（答案內容）

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| entries | AnswerEntry[] | 答案陣列；單題長度為 1，題組依 `answerCells` 數量 |

**驗證規則**：
- 每個 `AnswerEntry.text` 不可空白（trim 後長度 > 0）
- 每個 `AnswerEntry.text` 的 `[...text].length` ≤ 300
- 前後端均使用 `[...str].length` 計算 Unicode code point 數

---

### AnswerEntry（單一輸入框的答案）

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| subLabel | string | 對應 `AnswerCell.subLabel`；單題為 `''`，題組小題為 `'(1)'`、`'(2)'` 等 |
| text | string | 學生輸入的答案文字 |

---

### SerialGenerator（流水號產生器）

**儲存位置**：`src/store/serial.js`

| 成員 | 說明 |
|------|------|
| `let counter` | 模組層級變數，初始值 0 |
| `next(): number` | 執行 `return ++counter`，返回遞增後的值 |
| `reset()` | 測試專用；將 counter 歸零 |

**原子性保證**：Node.js 單執行緒事件迴圈，`++counter` 為同步操作，兩次呼叫之間不可能有任何非同步交錯，故流水號天然唯一遞增，無競態條件。

---

### AnswerStore（答案儲存）

**儲存位置**：`src/store/answers.js`

| 成員 | 說明 |
|------|------|
| `save(answer)` | 將 Answer 推入對應 questionNumber 的陣列（依 serialNumber 插入） |
| `findFirst(questionNumber, studentId): Answer\|null` | 取得指定學生此題的第一筆回答（`isDuplicate: false` 的那筆）；供 GET 題目狀態查詢用 |
| `getRanking(questionNumber): Answer[]` | 回傳此題所有**非重複**答案，依 `adjudicatedAt` 升冪排列（adjudicatedAt 相同時 serialNumber 升冪）；供 RankingModule 計算排名用 |
| `getAllByQuestion(questionNumber, { excludeDuplicates?: boolean }): Answer[]` | 回傳此題所有有效答案；`excludeDuplicates: true` 時過濾掉 `isDuplicate === true` 的筆；供後續子功能列出所有學生作答用，不會出現同一學生兩次 |

---

### SubmitQueue（送出佇列）

**儲存位置**：`src/store/submitQueue.js`

| 成員 | 說明 |
|------|------|
| `queue: Answer[]` | 模組層級陣列；依流水號遞增排列（FIFO） |
| `enqueue(answer)` | 推入佇列尾端 |
| `dequeueAll(): Answer[]` | 取出所有待處理答案（清空佇列）；供 QueueProcessor 呼叫 |
| `getPendingCount(): number` | 回傳尚未處理的佇列長度（目前未被呼叫） |

### QueueProcessor（背景佇列處理器）

**儲存位置**：`src/store/submitQueue.js`（同檔案）

| 成員 | 說明 |
|------|------|
| `_processedSet: Set<string>` | 模組層級 Set；key = `"studentId:questionNumber"`；追蹤已計入排名的組合 |
| `processAll()` | 依 serialNumber 順序處理佇列中所有答案；計算 `adjudicatedAt = receivedAtHr + 0n`；以 `_processedSet` 決定是否計入排名；**重複筆設 `answer.isDuplicate = true`**；呼叫 `RankingModule.updateProvisionalRanking()` |

### RankingModule（排名模組）

**儲存位置**：`src/store/ranking.js`

| 成員 | 說明 |
|------|------|
| `_finalResults: Map<string, Answer>` | 模組層級 Map；key = questionNumber；存放已確定的最終第一名 |
| `getProvisionalFirst(questionNumber): Answer\|null` | 即時呼叫 `AnswerStore.getRanking()` 取第一筆（不快取，每次都重新計算） |
| `updateProvisionalRanking(questionNumber): void` | QueueProcessor 在每次處理非重複筆後呼叫；本函式為空函式，暫定第一名由 `getProvisionalFirst()` 即時計算，不需額外狀態 |
| `finalizeRanking(questionNumber): void` | **由教師關題路由在 `processAll()` 完成後呼叫**（即使佇列已空也執行）；從 AnswerStore 取排名後將第一名存入 `_finalResults` |
| `getFinalFirst(questionNumber): Answer\|null` | 供後續子功能查詢最終第一名的 `studentId` 與 `group` |

---

### Question（題目，來自 002）

**來源**：`src/store/questions.js`（002 已實作，不修改 store；003 只修改 `routes/questions.js`）

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| questionNumber | string | 題號 |
| status | string | `'CLOSED'` \| `'OPEN'` \| `'FINISHED'` |
| answerCells | AnswerCell[] | 小題清單（來自 002） |

**AnswerCell（來自 002，`src/services/worksheetParser.js` 解析後存入 questionsStore）**：

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| rowIndex | number | 此作答格在學習單 grid 中的列索引 |
| columnIndex | number | 此作答格在學習單 grid 中的欄索引 |
| subLabel | string | 小題標記；題組小題為 `'(1)'`、`'(2)'` 等，單題為 `''` |

---

### Student（學生，來自 001）

**來源**：`src/store/students.js`（001 已實作）

| 欄位 | JS 型別 | 說明 |
|------|---------|------|
| studentId | string | 學號 |
| group | number | 組別 |
| connectionStatus | string | `'waiting'` \| `'answering'` \| `'offline'` |
| firstLoginAt | Date | 首次登入時間 |

---

## 記憶體資料結構（Node.js）

```js
// SerialGenerator（src/store/serial.js）
let counter = 0;
// next() = ++counter（同步，無競態）

// SubmitQueue + QueueProcessor（src/store/submitQueue.js）
const queue = [];           // Answer[]，FIFO
const _processedSet = new Set(); // key: "studentId:questionNumber"

// AnswerStore（src/store/answers.js）
// key: questionNumber (string)
// value: Answer[]（所有有效答案，含可能的重複筆，依 serialNumber 插入）
const answers = new Map();

// RankingModule（src/store/ranking.js）
// key: questionNumber (string)，value: Answer（最終第一名）
const _finalResults = new Map();
```

---

## 驗證規則彙整

### 答案文字（每個 AnswerEntry.text）

| 規則 | 前端 | 後端 |
|------|------|------|
| 不可空白（trim 後 > 0） | ✅ 顯示錯誤，阻止送出 | ✅ 回 INVALID |
| ≤ 300 Unicode code points（`[...str].length`） | ✅ 即時顯示錯誤 | ✅ 回 INVALID + 原因 |

### Session 驗證（`requireStudentApi`）

| 情況 | HTTP 狀態 | 回應 JSON |
|------|-----------|-----------|
| 無 Session / 未登入 | 401 | `{ ok: false, error: '請先登入', redirect: '/student/login' }` |
| Session 過期 | 401 | `{ ok: false, error: '登入已過期，請重新登入', redirect: '/student/login?expired=1' }` |
