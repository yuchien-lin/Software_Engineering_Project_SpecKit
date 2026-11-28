# Implementation Plan: 匯入題目與題目開關

**Branch**: `002-import-questions` | **Date**: 2026-11-28 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/002-import-questions/spec.md`

---

## Summary

教師登入後可透過兩種方式匯入 Google Sheets 學習單（從雲端資料夾清單選取，或直接貼上連結），系統動態解析「題號」與「作答」欄位及小題標記 (1)(2)，將題目（含作答格位置）以三態狀態機（CLOSED/OPEN/FINISHED）存入伺服器記憶體，並提供每題的開啟/結束開關。技術方案沿用 001 的 Node.js + Express + Socket.IO 技術棧，透過 `googleapis@144.0.0` 以服務帳戶存取 Google Drive 與 Google Sheets，使用依賴注入搭配假資料進行測試。

---

## Technical Context

**Language/Version**: Node.js ≥ 18（現有專案，沿用 001）

**Primary Dependencies**:
- `express@4.22.3`（已安裝）
- `socket.io@4.8.1`（已安裝）
- `express-session@1.19.0`（已安裝）
- `dotenv@16.4.7`（已安裝）
- `googleapis@144.0.0`（新增，Apache-2.0）

**Storage**: 伺服器記憶體（Map，沿用 `src/store/students.js` 模式），無資料庫

**Testing**: `node:test` + `node:assert`（沿用 001，零額外依賴）；假資料透過依賴注入方式注入

**Target Platform**: Windows/Linux 伺服器（Node.js 程序）

**Project Type**: Web 應用程式（含前後端，以 Express 伺服器提供靜態頁面與 REST API）

**Performance Goals**: 課堂單教師使用，無高並發要求；API 回應 < 5s（包含 Google API 呼叫，含重試最多 2 次共 6s 超時）

**Constraints**:
- 金鑰檔不得進入版本控制
- 不在測試中連線真實 Google 服務
- 外部套件版本固定（`package-lock.json` 鎖版）
- 合併儲存格須正確處理（兩步驟 API 策略）
- 表頭列不固定在第一列，須動態掃描找出（實際學習單前有空白列與標題列）
- 題組作答格為小題標記右側的欄，不是標記本身所在格；空白分隔列不可產生作答格

**Scale/Scope**: 單教師帳號；題目數量無上限，單頁捲動；課堂結束後資料即消失（記憶體儲存）

---

## Constitution Check

*依 `.specify/memory/constitution.md` 原則逐條對照*

| 原則 | 要求 | 本功能 | 狀態 |
|------|------|--------|------|
| 1. PlantUML 圖表 | component / class / sequence 存於 `./diagrams/`，附 PNG | `diagrams/002-component.puml/.png`、`diagrams/002-class.puml/.png`、`diagrams/002-sequence.puml/.png` 均已建立 | ✅ |
| 2. 環境變數 | 秘密不寫死，從 `.env` 讀取 | `GOOGLE_SERVICE_ACCOUNT_KEY_PATH`、`GOOGLE_DRIVE_FOLDER_ID` 從 `.env` 讀取；金鑰檔加入 `.gitignore` | ✅ |
| 3. 前後端驗證 | 輸入驗證前後端均需實作 | 後端：URL 格式、欄位存在性、狀態機；前端：連結格式提示 | ✅ |
| 4. 動態解析 | 不寫死儲存格位置 | 以「題號」「作答」欄名動態定位，含合併儲存格展開 | ✅ |
| 5. 版本固定 | 外部套件固定版本並標示授權 | `googleapis@144.0.0`，Apache-2.0；已於 research.md 記錄 | ✅ |
| 6. npm audit | 安裝後執行 `npm audit` | 計畫於安裝步驟執行 | ✅ |
| 7. 繁體中文 UI | 所有介面文字使用繁體中文 | 錯誤訊息、按鈕、狀態標籤均以繁體中文呈現 | ✅ |

**違規**: 無。所有原則均符合。

---

## Project Structure

### Documentation (this feature)

```text
specs/002-import-questions/
├── plan.md              ← 本檔案（/speckit-plan 輸出）
├── spec.md              ← 功能規格（/speckit-specify 輸出）
├── research.md          ← Phase 0 輸出（技術決策）
├── data-model.md        ← Phase 1 輸出（資料模型）
├── quickstart.md        ← Phase 1 輸出（驗證指南）
├── contracts/
│   └── http-routes.md   ← Phase 1 輸出（HTTP API 合約）
└── tasks.md             ← Phase 2 輸出（/speckit-tasks 指令建立，非 /speckit-plan）
```

### Source Code (新增 / 修改的檔案)

```text
# 新增
src/
├── store/
│   └── questions.js          ← 題目記憶體儲存（Map 模式，沿用 students.js）
├── services/
│   ├── sheetsService.js      ← Google Drive + Sheets 存取（含重試邏輯）
│   └── worksheetParser.js    ← 學習單解析（合併儲存格展開 + 欄位偵測）
└── routes/
    └── questions.js          ← 題目管理 REST API（5 個端點）

public/
└── teacher/
    └── [console 頁面或元件]  ← 題目管理 UI 區塊（依現有頁面結構決定）

test/
├── worksheetParser.test.js   ← 解析器單元測試（假資料注入）
├── sheetsService.test.js     ← 服務層測試（假 googleapis 客戶端）
└── questionsStore.test.js    ← 狀態機與 store 測試

credentials/                   ← 金鑰檔目錄（加入 .gitignore）
└── .gitkeep

# 修改
.env.example                  ← 新增 GOOGLE_SERVICE_ACCOUNT_KEY_PATH、GOOGLE_DRIVE_FOLDER_ID
.gitignore                    ← 新增 credentials/
package.json                  ← 新增 googleapis@144.0.0
src/config.js                 ← 新增環境變數驗證
src/server.js                 ← 掛載 questions 路由
```

**Structure Decision**: 沿用 001 的單專案結構（無 backend/frontend 分離），路由放 `src/routes/`，服務放 `src/services/`，store 放 `src/store/`，測試放 `test/`，靜態前端放 `public/`。

---

## Phase References

| Phase | 輸出物 | 狀態 |
|-------|--------|------|
| Phase 0: Research | [research.md](research.md) | ✅ 完成 |
| Phase 1: Design | [data-model.md](data-model.md)、[contracts/http-routes.md](contracts/http-routes.md)、[quickstart.md](quickstart.md) | ✅ 完成 |
| Phase 2: Tasks | tasks.md（由 `/speckit-tasks` 建立） | ⏳ 待執行 |
| Phase 3–7: Implementation | 見 tasks.md | ⏳ 待執行 |

---

## Complexity Tracking

> 無 Constitution Check 違規，本節不適用。
