# 實作計劃：搶答送出與判定

**分支**: `003-buzzer-submit-judge` | **日期**: 2026-11-28 | **規格**: [spec.md](spec.md)

---

## 摘要

本子功能實作課堂搶答系統的核心搶答機制：學生在等待畫面時自動跳轉至題目選單（教師開題後觸發）、填寫並送出答案、伺服器以高精度時間與遞增流水號收件判定、背景依流水號順序處理去重與排名、教師關題後等待佇列清空確認第一名。技術上沿用 001/002 的 Node.js + Express + Socket.IO + 純 HTML/JS 架構，不新增外部套件；需修改 002 的 `questions.js` 路由新增 Socket.IO 推送。

---

## 技術背景

**語言/版本**: Node.js v20+（內建 `process.hrtime.bigint()`、`node:test`）

**主要相依套件**:
- `express@4.22.3`（HTTP 路由）
- `express-session@1.19.0`（Session 管理）
- `socket.io@4.8.1`（即時雙向通訊；開題/關題推播）
- `dotenv@16.4.7`（環境變數）

**儲存**: 伺服器記憶體（`Map`）；`answersStore`、`submitQueue`、`serialGenerator` 均為記憶體模組

**測試**: `node:test`（Node.js 內建）；壓力測試在測試程序內啟動伺服器，讓 100 位學生透過 HTTP 路由同時送出，不連接真實 Google 服務

**目標平台**: localhost:3000（單機開發環境）

**效能目標**：
- 學生點擊「搶答！」到畫面鎖定顯示「傳送中」< 100 毫秒（前端即時鎖定，不等待伺服器，SC-003）
- 100 位學生 3 秒內送出，流水號無重複、無遺漏（SC-002）
- 教師開題後所有已連線學生 2 秒內自動跳轉（SC-001）

**限制**: 答案最長 300 Unicode code points；自動重送最多 3 次（間隔 3 秒）；延遲固定為 0

---

## Constitution Check

*依 `.specify/memory/constitution.md` 原則逐條對照*

| 原則 | 狀態 | 說明 |
|------|------|------|
| 原則 1：PlantUML 設計優先 (Design-First with PlantUML) | ✅ | 三張 diagrams/003/003-*.puml 為本計劃主要藍圖；已於 speckit-specify 階段生成 PNG |
| 原則 2：輸入驗證與錯誤訊息 | ✅ | 答案空白、300 字限制均做前端（即時）+ 後端（再次驗證）雙層驗證；錯誤訊息均為繁體中文；Session 失效回 JSON 不洩漏內部資訊 |
| 原則 3：機敏資料保護 | ✅ | 無新增機敏資料；沿用 001 Session 機制；Log 不記錄答案內容或 Session ID |
| 原則 4：動態解析外部資料 | N/A | 本子功能不涉及外部資料匯入/匯出（題目來自 002 的記憶體 store） |
| 原則 5：測試覆蓋與結果誠信 | ✅ | 每模組含正常案例與邊界案例；壓力測試驗證流水號完整性；不偽造結果；quickstart.md 列出人工驗證步驟 |
| 原則 6：一致性 | ✅ | 程式碼、文件、圖表命名一致（以 diagrams/003/ 為藍圖）；所有套件固定版本與授權見 research.md 決策 8 |
| 原則 7：語言一致性 (Language Consistency) | ✅ | 所有 UI 文字（按鈕、狀態標籤、錯誤訊息）、程式碼註解、文件使用繁體中文 |

**違規**: 無。

---

## 專案結構

### 規格文件（本子功能）

```text
specs/003-buzzer-submit-judge/
├── plan.md              ← 本文件
├── research.md          ← Phase 0 技術決策
├── data-model.md        ← Phase 1 資料模型
├── quickstart.md        ← Phase 1 驗證指南
├── contracts/
│   ├── http-routes.md   ← HTTP 路由合約
│   └── socketio-events.md ← Socket.IO 事件合約（新增 + 沿用）
└── tasks.md             ← Phase 2（由 /speckit-tasks 產生）
```

### 新增原始碼

```text
src/
├── routes/
│   └── student.js         ← 新增 GET /api/student/questions、POST /api/student/answers（已存在，新增路由）
├── store/
│   ├── serial.js          ← 新增：SerialGenerator（流水號）
│   ├── answers.js         ← 新增：AnswerStore（答案記憶體儲存）
│   ├── submitQueue.js     ← 新增：SubmitQueue + QueueProcessor（背景佇列與處理器）
│   └── ranking.js         ← 新增：RankingModule（暫定 / 最終第一名；_finalResults）
└── services/
    └── answerValidator.js ← 新增：答案格式驗證（空白、300 字 Unicode code point）

public/
└── student/
    ├── questions.html     ← 新增：題目選單頁
    └── answer.html        ← 新增：作答頁

test/
├── serial.test.js           ← 新增：流水號唯一性與遞增性
├── answerValidator.test.js  ← 新增：空白驗證、300 字邊界
├── answersStore.test.js     ← 新增：存取、排序
├── submitQueue.test.js      ← 新增：FIFO 順序、_processedSet 去重邏輯
├── submitApi.test.js        ← 新增：收件流程端對端（session mock）
├── stress.test.js           ← 新增：壓力測試（100 位學生、290 字、3 秒）
├── rankingModule.test.js    ← 新增：RankingModule 暫定 / 最終第一名邏輯
└── rankingIntegration.test.js ← 新增：排名整合測試（依序送出、去重、同組、空佇列）
```

### 修改原始碼（⚠ 003 修改既有檔案）

```text
src/
├── routes/
│   └── questions.js       ← 修改（002）：PATCH .../open 與 .../finish 加入 io.emit 推播
├── middleware/
│   └── accessControl.js   ← 修改（001）：新增 requireStudentApi（JSON 回應版學生驗證）
└── server.js              ← 修改（001）：新增 app.set('io', io)；修改（T033）：斷線時只刪除同一 socket 的 socketsStore 紀錄

public/
└── student/
    ├── waiting.html       ← 修改（001）：監聽 question:open 事件後跳轉至 /student/questions；修改（T035）：session:expired 改為直接導向
    ├── questions.html     ← 修改（T035）：session:expired 改為直接導向
    └── answer.html        ← 修改（T035）：session:expired 改為直接導向

public/
└── teacher/
    └── console.html       ← 修改（T034）：所有 API 呼叫與 60 秒輪詢偵測 Session 過期後自動導向
```

**結構決策**：Web 應用程式模式（前後端同源），沿用 001/002 結構；`requireStudentApi` 與現有 `requireStudent` 分離以支援 API 路由的 JSON 錯誤回應。

---

## Complexity Tracking

無需填寫（Constitution Check 無違規）。
