# Implementation Plan: 結果顯示與即時同步

**Branch**: `004-result-display-sync` | **Date**: 2026-11-29 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/004-result-display-sync/spec.md`

---

## Summary

在現有課堂搶答系統（Node.js + Express 4 + Socket.IO 4 + 純 HTML/JS）上，擴充控制台的題目管理（全部開放、查看詳細頁、結算）、教師端即時推送（answers:batch → 教師專用 room）、學生端結算結果顯示（settle:published → questions.html）、草稿保留（localStorage），以及重新整理後的狀態還原（GET /api/teacher/questions 回傳 worksheetId；GET /api/student/questions 回傳已公布結果）。不引入新套件，沿用記憶體儲存。

---

## Technical Context

**Language/Version**: Node.js 18+（使用 `process.hrtime.bigint()`、內建 `node:test`）

**Primary Dependencies**:
- express 4.22.3
- express-session 1.19.0
- socket.io 4.8.1
- dotenv 16.4.7

**Storage**: 記憶體（Map / Array），無資料庫

**Testing**: `node:test`（內建，`npm test` → `node --test`）

**Target Platform**: 本地區域網路 classroom server

**Project Type**: Web service（Express REST API + Socket.IO 即時推送）

**Performance Goals**:
- SC-001: 開題→學生感知 ≤ 1 秒
- SC-002: 結算→學生看到結果 ≤ 2 秒
- SC-003: 題目詳細頁批次更新週期 0.2–0.5 秒（實作 300 ms）
- SC-004: 100 名學生同時送出，排名無重複順位

**Constraints**: 不新增 npm 套件；不改現有資料結構（Question / Answer）；現有路由順序不變

**Scale/Scope**: 同時在線學生 ≤ 100 人，題目數 ≤ 50 題

---

## Constitution Check

| 原則 | 狀態 | 備注 |
|------|------|------|
| 原則 1 — PlantUML | ✅ 通過 | `diagrams/004/*.puml` 與 PNG 已完成，以此為藍圖 |
| 原則 2 — 輸入驗證 | ✅ 設計涵蓋 | `POST /api/teacher/settle`、`PATCH /api/teacher/questions/open-all`、`GET /api/teacher/questions/:qn/answers` 均需後端驗證參數格式（見 contracts/http-routes.md） |
| 原則 3 — 機敏資料 | ✅ 無新增 | 無新環境變數；沿用 `.env.example`；`activityPhase.js` 純 in-memory，無機敏值 |
| 原則 4 — 動態解析 | N/A | 本功能不匯入外部資料 |
| 原則 5 — 測試覆蓋 | ✅ 設計涵蓋 | 每個新增模組單元測試 + 結算/批次推送/資訊不洩漏整合測試（見 Project Structure） |
| 原則 6 — 一致性 | ✅ 設計涵蓋 | 所有名稱與 `diagrams/004/` 一致；本 plan 為設計文件 |
| 原則 7 — 語言 | ✅ 設計涵蓋 | 介面文字與程式碼註解使用繁體中文 |

**Gate 判定：通過，無違規需特別說明。**

---

## Project Structure

### Documentation (this feature)

```text
specs/004-result-display-sync/
├── plan.md              ← 本檔案
├── research.md          ← Phase 0 決策記錄
├── data-model.md        ← Phase 1 資料模型
├── quickstart.md        ← Phase 1 驗證指南
├── contracts/
│   ├── http-routes.md   ← Phase 1 HTTP 路由合約
│   └── socketio-events.md ← Phase 1 Socket.IO 事件合約
└── tasks.md             ← Phase 2（/speckit-tasks 產生）
```

### Source Code

```text
# 新增檔案
src/
├── routes/
│   └── settle.js                      ← POST /api/teacher/settle
└── store/
│   └── activityPhase.js               ← isSettling / setSettling / markPublished / getPublished
└── services/
    └── answersBatchService.js         ← 每 300 ms 彙整推送 answers:batch 至教師 room

public/
└── teacher/
    └── question.html                  ← 題目詳細頁（新增）

test/
├── activityPhase.test.js              ← 單元測試
├── settleRoute.test.js                ← 整合測試（結算流程）
├── answersBatch.test.js               ← 整合測試（批次推送）
└── settleSecurityLeak.test.js         ← 整合測試（結算前不洩漏資訊）

# 修改檔案
src/
├── server.js                          ← io.use() 新增教師 session 分支；io.on('connection') 教師加入 teacher:room
├── routes/questions.js                ← 新增 PATCH open-all、GET /:qn/answers
├── routes/teacher.js                  ← 新增 GET /teacher/question/:qn 頁面路由
└── routes/student.js                  ← GET /api/student/questions 加回傳 publishedResults

public/
├── teacher/console.html               ← 新增「全部開放」「結算」「查看」按鈕；重整後依 worksheetId 選回學習單
├── student/questions.html             ← 監聽 settle:published；顯示已公布結果
└── student/answer.html                ← localStorage 草稿儲存 / 清除 / 回填
```

**Structure Decision**: 沿用現有單一專案結構（Express 路由 + 純 HTML 前端），不引入 MVC framework 或 build 工具。新模組遵循現有命名慣例（store/routes/services 分層）。

---

## Complexity Tracking

> 無 Constitution 違規，本節不需填寫。

