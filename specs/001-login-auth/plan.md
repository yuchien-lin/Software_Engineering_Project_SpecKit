# 實作計劃：登入驗證

**分支**: `001-login-auth` | **日期**: 2026-11-27 | **規格**: [spec.md](spec.md)

---

## 摘要

本子功能實作課堂搶答系統的登入驗證，包含教師帳號密碼登入、學生學號組別登入、存取控制中介層（三向分支）、Session 管理（4 小時到期 + 多裝置踢除）、教師登出，以及 Socket.IO 離線偵測框架。

技術選型：Node.js + Express 後端、純 HTML/CSS/JS 前端、Socket.IO 即時通訊、伺服器記憶體存儲、localhost:3000。

---

## 技術背景

**語言/版本**: Node.js v20+（內建 `crypto`、`node:test`）

**主要相依套件**:
- `express@4.22.3`（HTTP 伺服器與路由）
- `express-session@1.19.0`（Session 管理，HttpOnly Cookie）
- `socket.io@4.8.1`（即時雙向通訊）
- `dotenv@16.4.7`（讀取 `.env`）

**儲存**: 伺服器記憶體（`Map` 存學生資料、express-session MemoryStore 存 Session）

**測試**: `node:test`（Node.js 內建）

**目標平台**: localhost:3000（單機開發環境）

**專案類型**: Web 應用程式（前後端同源）

**效能目標**: 教師登入流程 ≤30 秒、學生登入流程 ≤15 秒、錯誤訊息顯示 ≤1 秒（SC-001 至 SC-003）

**限制**: Session 4 小時到期；≤100 名同時在線學生；不提供持久化儲存

---

## Constitution Check

| 原則 | 狀態 | 說明 |
|------|------|------|
| 原則 1：PlantUML 設計優先 | ✅ | 三張 diagrams/001/001-*.puml 為本計劃主要藍圖 |
| 原則 2：輸入驗證與錯誤訊息 | ✅ | 學號/組別/帳號密碼均有前端+後端雙層驗證，見 data-model.md |
| 原則 3：機敏資料保護 | ✅ | TEACHER_ACCOUNT/TEACHER_PASSWORD/SESSION_SECRET 僅從 `.env` 讀取；Log 不記錄密碼或 Session ID；提供 `.env.example` |
| 原則 4：動態解析外部資料 | N/A | 本子功能不涉及外部資料匯入/匯出 |
| 原則 5：測試覆蓋與結果誠信 | ✅ | node:test 覆蓋正常案例與邊界案例，見 quickstart.md；另依 quickstart.md 情境 1～10 進行人工驗證，結果記錄於 verification.md |
| 原則 6：一致性 | ✅ | 程式碼、文件、圖表以本計劃為藍圖保持一致；外部套件固定版本與授權見 research.md 決策 6 |
| 原則 7：語言一致性 | ✅ | 所有 UI 文字、程式碼註解、文件使用繁體中文 |

---

## 專案結構

### 規格文件（本子功能）

```text
specs/001-login-auth/
├── plan.md              ← 本文件
├── research.md          ← Phase 0 技術決策
├── data-model.md        ← Phase 1 資料模型
├── quickstart.md        ← Phase 1 驗證指南
├── contracts/
│   ├── http-routes.md   ← HTTP 路由合約
│   └── socketio-events.md ← Socket.IO 事件合約
└── tasks.md             ← Phase 2（由 /speckit-tasks 產生）
```

### 原始碼（專案根目錄）

```text
src/
├── server.js            ← 主入口：Express + Socket.IO 初始化
├── config.js            ← 讀取並驗證環境變數
├── middleware/
│   └── accessControl.js ← 存取控制中介層（三向分支）
├── routes/
│   ├── teacher.js       ← 教師登入/登出路由
│   └── student.js       ← 學生登入路由
├── services/
│   ├── inputValidator.js ← 輸入格式驗證模組（學號/組別/帳號密碼）
│   ├── teacherAuth.js   ← 教師驗證模組（HMAC 比對）
│   ├── teacherLogout.js ← 教師登出模組（使教師 Session 失效）
│   ├── studentAuth.js   ← 學生驗證模組與 Session 踢除
│   └── sessionManager.js ← Session 管理模組（建立/失效/依使用者踢除）
└── store/
    ├── students.js      ← 學生 Map（記憶體存儲）
    └── sockets.js       ← studentId → Socket 對應 Map（供踢除推播與過期偵測使用）

public/
├── index.html
├── teacher/
│   ├── login.html
│   └── console.html
└── student/
    ├── login.html
    └── waiting.html

test/
├── pages.test.js
├── teacherAuth.test.js
├── teacherLogout.test.js
├── studentAuth.test.js
├── accessControl.test.js
└── inputValidation.test.js

.env.example             ← 範例設定（不含真實值）
```

**結構決策**：Web 應用程式模式（前後端同源）。後端使用 `src/` 組織模組；前端靜態 HTML 置於 `public/`；測試獨立於 `test/`。

---

## Complexity Tracking

無需填寫（Constitution Check 無違規）。
