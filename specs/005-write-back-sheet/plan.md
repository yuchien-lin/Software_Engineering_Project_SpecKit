# Implementation Plan: 寫回 Google Sheet

**Branch**: `005-write-back-sheet` | **Date**: 2026-11-29 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/005-write-back-sheet/spec.md`

## Summary

教師在控制台按下「寫回 Google Sheet」後，系統將已公布題目的第一名答案批次寫入對應的 Google Sheet 儲存格。技術方案：新增 `WriteBackQueue`（循序佇列）、`POST /api/teacher/write-back` 路由、`writeBackService`（組裝 payload 並執行 batchUpdate），以及 `worksheetParser` 佔位符解析功能，全部沿用既有 Node.js／Express／googleapis／in-memory 技術棧，不新增套件。

## Technical Context

**Language/Version**: Node.js（版本沿用現有）, JavaScript (CommonJS)

**Primary Dependencies**: Express 4.22.3, googleapis ^144.0.0, node:test（原生測試框架）

**Storage**: in-memory store（現有 `src/store/` 模組），無資料庫

**Testing**: node:test（原生），仿照 `test/importClear.test.js` 以 `require.cache` 替換 googleapis

**Target Platform**: Node.js server，本地執行

**Project Type**: Web service（教師控制台 + Express API）

**Performance Goals**: 寫入操作為教師手動觸發，無高併發需求

**Constraints**: 寫入期間按鈕停用（前端），後端使用 WriteBackQueue 循序排隊；不新增套件

**Scale/Scope**: 單一班級，數十道題目

## Constitution Check

| 原則 | 狀態 | 說明 |
|------|------|------|
| 原則 1：PlantUML 設計優先 | ✅ 通過 | diagrams/005/ 三張圖已完成（.puml），PNG 以 Java 25 產生 |
| 原則 2：輸入驗證與錯誤訊息 | ✅ 通過 | requireTeacher 驗證 Session；尚未匯入／無已公布題目回 400；Google 錯誤回 502 含繁體中文訊息 |
| 原則 3：機敏資料保護 | ✅ 通過 | Service account 金鑰路徑來自 `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` 環境變數（`config.googleKeyPath`），測試使用假路徑 |
| 原則 4：動態解析外部資料 | ✅ 通過 | 佔位符動態解析儲存格位置；有佔位符優先，無才用表頭模式 |
| 原則 5：測試覆蓋 | ✅ 通過 | 需補充 WriteBackQueue、writeBackService、WriteBackRoute、findPlaceholders 測試 |
| 原則 6：一致性 | ✅ 通過 | 命名與 diagrams/005/ 完全一致 |
| 原則 7：語言一致性 | ✅ 通過 | 錯誤訊息、介面文字一律繁體中文 |

## Project Structure

### Documentation (this feature)

```text
specs/005-write-back-sheet/
├── plan.md              # This file
├── research.md          # Phase 0 output
├── data-model.md        # Phase 1 output
├── quickstart.md        # Phase 1 output
├── contracts/           # Phase 1 output
│   └── write-back.md
└── tasks.md             # Phase 2 output (/speckit-tasks command)
```

### Source Code (repository root)

```text
src/
├── routes/
│   └── writeBack.js          # 新增：POST /api/teacher/write-back
├── services/
│   ├── sheetsService.js      # 修改：新增 createSheetsWriteClient
│   ├── worksheetParser.js    # 修改：新增 findPlaceholders、parseByPlaceholders
│   └── writeBackService.js   # 新增：buildPayload、execute、toCellNotation
├── store/
│   └── writeBackQueue.js     # 新增：WriteBackQueue（enqueue、isWriting、reset）
└── server.js                 # 修改：掛載 writeBackRouter

public/teacher/
└── console.html              # 修改：新增「寫回 Google Sheet」按鈕與狀態訊息

test/
├── writeBack.test.js         # 新增：WriteBackQueue、writeBackService、route 整合測試
└── worksheetParser.test.js   # 修改：新增 findPlaceholders、parseByPlaceholders 測試
```

**Structure Decision**: 沿用現有單一專案結構（Option 1）。新增檔案與既有模式完全一致：route 在 `src/routes/`，service 在 `src/services/`，store 在 `src/store/`，測試在 `test/`。

## Complexity Tracking

> 本功能無 Constitution 違規，此表為空。
