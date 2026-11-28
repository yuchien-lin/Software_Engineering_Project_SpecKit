# Implementation Plan: 匯入題目與題目開關

**Branch**: `002-question-import` | **Date**: 2026-11-28 | **Spec**: [spec.md](spec.md)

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

| 原則 | 要求摘要 | 本功能做法 | 狀態 |
|------|----------|------------|------|
| 1. PlantUML 設計優先 (Design-First with PlantUML) | component / class / sequence 存於 `./diagrams/`，附 PNG；實作後驗證程式碼與圖表一致 | `diagrams/002/002-component.puml/.png`、`diagrams/002/002-class.puml/.png`、`diagrams/002/002-sequence.puml/.png` 均已建立並在實作後同步更新 | ✅ |
| 2. 輸入驗證與錯誤訊息 | 前後端均需驗證；失敗回傳繁體中文錯誤訊息；不洩漏系統內部資訊 | 後端：URL 格式正規式驗證、欄位存在性、狀態機非法轉換；前端：連結格式即時提示；錯誤訊息均為繁體中文 | ✅ |
| 3. 機敏資料保護 | 金鑰等機敏資料只存環境變數；提供 `.env.example`；`.env` 加入 `.gitignore` | `GOOGLE_SERVICE_ACCOUNT_KEY_PATH`、`GOOGLE_DRIVE_FOLDER_ID` 從 `.env` 讀取；`credentials/` 加入 `.gitignore`；`.env.example` 已更新 | ✅ |
| 4. 動態解析外部資料 | 不寫死儲存格位置；依文件內容動態判斷；格式不符時回傳清楚錯誤 | 以「題號」「作答」欄名動態定位；支援合併儲存格展開；格式錯誤回傳對應中文訊息 | ✅ |
| 5. 測試覆蓋與結果誠信 | 每功能含正常案例與邊界案例；不偽造結果；回報測試指令與結果；列出人工驗證步驟 | `worksheetParser`（16 測試）、`sheetsService`（7 測試）、`questionsStore`（15 測試）、`questionsAccess`（4 測試）均已執行並回報（全套 76 通過 / 0 失敗）；quickstart.md 列出 5 個手動驗證場景 | ✅ |
| 6. 一致性 | 程式碼、文件與圖表命名一致；外部套件標示版本、來源與授權 | 圖表已更新為實際模組與函式名稱；`googleapis@144.0.0`，Apache-2.0，來源 npm，已於 research.md 記錄 | ✅ |
| 7. 語言一致性 | 介面、程式碼註解、文件一律使用繁體中文 | 錯誤訊息、按鈕、狀態標籤均以繁體中文呈現；程式碼內無英文介面字串 | ✅ |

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
    └── console.html          ← 題目管理 UI 區塊（含下拉選單匯入、連結匯入、題目列表）

test/
├── worksheetParser.test.js   ← 解析器單元測試（假資料注入）
├── sheetsService.test.js     ← 服務層測試（假 googleapis 客戶端）
├── questionsStore.test.js    ← 狀態機與 store 測試
└── questionsAccess.test.js   ← 教師路由存取控制測試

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
| Phase 2: Tasks | tasks.md（由 `/speckit-tasks` 建立） | ✅ 完成 |
| Phase 3–7: Implementation | 見 tasks.md | ✅ 完成 |

---

## Complexity Tracking

> 無 Constitution Check 違規，本節不適用。
