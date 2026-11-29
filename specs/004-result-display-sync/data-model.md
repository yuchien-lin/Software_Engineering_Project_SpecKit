# Data Model: 結果顯示與即時同步

**Branch**: `004-result-display-sync` | **Date**: 2026-11-29
**藍圖來源**: diagrams/004/004-class.puml

---

## 沿用實體（無結構變更）

### Question（`src/store/questions.js`）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `questionNumber` | `string` | 題號（唯一鍵） |
| `status` | `'CLOSED' \| 'OPEN' \| 'FINISHED'` | 題目狀態（`updateStatus` 管控轉換合法性） |
| `answerCells` | `AnswerCell[]` | 作答格列表 |

**狀態轉換限制**（現有程式已實作，本功能沿用）：
- `FINISHED → OPEN`：拋出例外（已結束無法重開）
- `CLOSED → FINISHED`：拋出例外（未開放不可直接結束）
- `OPEN → OPEN` / `FINISHED → FINISHED`：拋出例外（重複操作）

### Answer（`src/store/answers.js`）

| 欄位 | 型別 | 說明 |
|------|------|------|
| `questionNumber` | `string` | 對應題號 |
| `studentId` | `string` | 學號 |
| `group` | `number` | 組別 |
| `content.entries` | `{subLabel, text}[]` | 作答內容 |
| `serialNumber` | `number` | 伺服器全域遞增流水號 |
| `receivedAtHr` | `bigint` | 伺服器收件時間（`process.hrtime.bigint()`） |
| `adjudicatedAt` | `bigint \| null` | 判定時間（`processAll` 後寫入 `receivedAtHr + 0n`） |
| `isDuplicate` | `boolean` | 是否為同學同題的重複送出（排名時排除） |

---

## 新增實體

### ActivityPhase（`src/store/activityPhase.js`）

in-memory 單例，管理活動階段狀態。

| 欄位/方法 | 型別 | 說明 |
|----------|------|------|
| `_isSettling` | `boolean` | 結算是否正在處理中 |
| `_published` | `Set<string>` | 已公布結果的題號集合 |
| `_round` | `number` | 匯入輪次（初始為 0，每次匯入成功後 +1） |
| `isSettling()` | `() → boolean` | 是否結算中 |
| `setSettling(flag)` | `(boolean) → void` | 設定結算中狀態 |
| `markPublished(questionNumbers)` | `(string[]) → void` | 將這些題號標記為已公布 |
| `getPublished()` | `() → string[]` | 取得已公布的題號陣列 |
| `clearPublished()` | `() → void` | **匯入時使用**：清除已公布題號（不影響 `_round`） |
| `nextRound()` | `() → void` | **匯入時使用**：`_round += 1` |
| `getRound()` | `() → number` | 取得目前輪次，回傳給學生端（`GET /api/student/questions`） |
| `reset()` | `() → void` | **僅供測試用**：清除所有狀態（含 `_round` 歸零） |

**狀態語意**：
- `_isSettling = true`：結算正在進行，同一時間的第二次 settle 請求應回 409
- `_isSettling = false` + `_published.size > 0`：結算已完成，可再次結算（FR-014）
- `_published`：只增不減（`markPublished` 只 add，不 clear），確保已公布結果不因新一輪作答而消失；匯入時呼叫 `clearPublished()` 而非 `reset()` 以保留 `_round` 的遞增語意
- `_round`：每次匯入成功後遞增，回傳給前端，作為 localStorage 草稿 key 的一部分（`draft:{round}:{studentId}:{questionNumber}`），避免舊草稿回填到新學習單的同題號
- **匯入後各 store 清除方式**（FR-021，正式使用而非僅供測試）：`answersStore.clear()`、`rankingModule.clear()`、`submitQueue.reset()`、`serial.reset()`、`activityPhase.clearPublished()` + `activityPhase.nextRound()`

---

### SettlementResult（衍生，不獨立儲存）

由 `rankingModule.getFinalFirst(questionNumber)` 衍生，在 `POST /api/teacher/settle` 回應與 `settle:published` 事件中組裝：

```json
{
  "questionNumber": "1",
  "first": {
    "studentId": "S001",
    "group": 3
  }
}
```

若該題無有效回答，`"first"` 為 `null`（FR-013）。

---

## API 回應欄位新增（實體擴充）

### GET /api/student/questions 新增 `publishedResults`

現有回應加入選用欄位，只在 `activityPhase.getPublished().length > 0` 時附上：

```json
{
  "ok": true,
  "round": 1,
  "questions": [ /* 現有格式不變 */ ],
  "publishedResults": [
    {
      "questionNumber": "1",
      "first": { "studentId": "S001", "group": 3 },
      "myGroupWon": true
    },
    {
      "questionNumber": "2",
      "first": null,
      "myGroupWon": false
    }
  ]
}
```

`myGroupWon` 計算：`first !== null && first.group === studentGroup`（`studentGroup` 由 `studentsStore.get(studentId).group` 取得）。

**安全限制**（FR-015、FR-016）：
- `publishedResults` 僅在 `activityPhase.getPublished()` 包含該題號時才列入
- 未公布的題目不出現在此陣列中，且 `questions[]` 中也不含其他學生的回答資訊

---

### GET /api/teacher/questions/:qn/answers 新端點

```json
{
  "ok": true,
  "questionNumber": "1",
  "status": "OPEN",
  "first": {
    "studentId": "S001",
    "group": 3,
    "adjudicatedAtMs": 1735000000000
  },
  "firstConfirmed": false,
  "answers": [
    {
      "rank": 1,
      "studentId": "S001",
      "group": 3,
      "entries": [{ "subLabel": "(1)", "text": "答案文字" }],
      "adjudicatedAtMs": 1735000000000
    }
  ]
}
```

`adjudicatedAtMs` = `Number(adjudicatedAt / 1_000_000n)`（BigInt nanoseconds → milliseconds）。
題目仍 `OPEN` 時由 `rankingModule.getProvisionalFirst` 取得，`firstConfirmed: false`；`FINISHED` 後由 `rankingModule.getFinalFirst` 取得，`firstConfirmed: true`。
`first` 為 `null` 表示尚無有效回答；只列出 `adjudicatedAt !== null` 的回答。

---

## 驗證規則

### PATCH /api/teacher/questions/open-all
- 無 request body（無需驗證內容）
- 後端：只對 `status === 'CLOSED'` 的題目呼叫 `updateStatus`，其餘忽略

### GET /api/teacher/questions/:qn/answers
- `qn`：必須是已存在的題號（`store.get(qn)` 非 null），否則 404

### POST /api/teacher/settle
- 無 request body
- 後端：`activityPhase.isSettling() === true` → 409（早期返回，不進入結算）
- 否則：setSettling(true) → 逐題處理 OPEN 題 → markPublished → settle:published → setSettling(false)（finally）
