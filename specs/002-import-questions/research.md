# Research: 匯入題目與題目開關

**Branch**: `002-question-import` | **Date**: 2026-11-28

---

## 決策 1：Google API 存取套件

**Decision**: 使用 `googleapis@144.0.0`（npm，Apache-2.0）
**Rationale**: 官方 Google API Node.js 客戶端，同時涵蓋 Google Drive 與 Google Sheets，服務帳戶認證流程直接內建；版本固定以確保可重現建置。
**Alternatives considered**:
- `@googleapis/drive` + `@googleapis/sheets` 個別套件：功能相同但需兩個套件；現行專案依賴數少，合併套件較簡潔。
- 直接呼叫 REST API（fetch）：需自行實作認證流程（JWT 簽署、access token 刷新），維護成本高。

**授權**: Apache-2.0（與現有 MIT/BSD 相容）
**來源**: https://www.npmjs.com/package/googleapis

---

## 決策 2：合併儲存格（Merged Cells）處理策略

**Decision**: 兩步驟取值——先以 `spreadsheets.values.get` 取得儲存格值的二維陣列，再以 `spreadsheets.get`（僅取 `sheets.merges` 屬性）取得合併範圍中繼資料；將合併範圍左上角的值填入同範圍內所有空白儲存格後再進行解析。
**Rationale**:
- `spreadsheets.values.get` 回傳的二維陣列中，合併範圍僅左上角有值，其餘格子為空字串或不存在。若直接解析，「題號」欄中跨多列的合併儲存格會導致除第一列外的題號遺失。
- `spreadsheets.get` 的 `merges` 陣列提供每個合併範圍的 `startRowIndex / endRowIndex / startColumnIndex / endColumnIndex`，可精確填補。
- 相較於使用 `includeGridData: true` 的完整格狀資料（payload 大、回應慢），此方法輕量。
**Alternatives considered**:
- `spreadsheets.get` with `includeGridData: true`：資料完整但回應 payload 大、解析複雜。
- 只用 `spreadsheets.values.get`，利用「往上找最近非空值」邏輯填補：無法區分合法空白格與合併格，易誤判。

---

## 決策 3：連結轉試算表 ID

**Decision**: 以正規表示式從 URL 擷取試算表 ID（`/spreadsheets/d/([a-zA-Z0-9_-]+)/`）；若輸入不含此模式，視為無效連結回傳錯誤。
**Rationale**: Google Sheets URL 格式固定，ID 位於 `/spreadsheets/d/` 與下一個 `/` 之間。若輸入已是純 ID（非 URL），同一正規式無法匹配，前端與後端均顯示「連結格式有誤」。
**Alternatives considered**:
- 同時支援純 ID 輸入：增加解析分支，且難以區分「純 ID」與「錯誤的短字串」。

---

## 決策 4：連線失敗自動重試策略

**Decision**: 在 `sheetsService` 中實作固定間隔重試，最多重試 2 次；每次等待 2 秒（與 spec FR-015 一致）；全部失敗後拋出「無法連線至雲端服務，請稍後再試」錯誤。
**Rationale**: 澄清 Q2 決定最多重試 2 次，每次間隔 2 秒（固定）。由呼叫方（路由層）捕捉錯誤並回傳 500（`GET /api/teacher/worksheets`）或 422（`POST /api/teacher/import`）。
**Alternatives considered**:
- 指數退避（2s / 4s）：可減少對外部服務的衝擊，但 spec FR-015 明確指定每次間隔 2 秒，不採用。
- 由路由層實作重試：邏輯散落，不一致。

---

## 決策 5：題目記憶體儲存結構

**Decision**: 沿用 001 的 `store/*.js` 模式，新增 `src/store/questions.js`，使用 `Map` 儲存，以 `questionNumber`（`'1'`、`'2'`…）為 key，值為 `{ questionNumber, status, answerCells }` 物件；無獨立 `id` 欄位。store 另以獨立欄位 `worksheetId` 記錄目前匯入的試算表 ID，供重新匯入時清除舊資料使用。
**Rationale**: 與 001 一致；無需資料庫依賴；題目狀態是短暫的課堂資料，重啟即重置符合使用情境。
**Alternatives considered**:
- 使用陣列：查詢與更新需迭代，Map 效能更佳。
- SQLite 持久化：引入額外依賴，超出本子功能需求。

---

## 決策 6：解析器「作答」欄偵測

**Decision**: 以表頭列掃描所有欄位，取第一個欄位名稱完全包含字串「作答」的欄索引作為主要作答欄；若存在多個「作答」相關欄，取首個匹配。若表頭不含「作答」欄，回傳錯誤。
**Rationale**: 使用者說明解析時須依「題號」與「作答」欄位動態定位；以「包含關係」而非完全比對可容忍欄位名稱略有差異（如「學生作答」）。
**Alternatives considered**:
- 完全比對「作答」：嚴格但對拼字差異零容忍。
- 以欄位位置猜測：違反「不得寫死儲存格位置」原則。

---

## 決策 7：測試策略

**Decision**: 以手工撰寫假資料物件（Fake Google API 回應）注入 `sheetsService`，透過依賴注入（`worksheetParser` 接受 `sheetsClient` 參數）避免真實 Google 連線；使用 `node:test` + `node:assert`，不引入 sinon 或 jest。
**Rationale**: 與 001 測試策略一致；保持零額外測試依賴。
**Alternatives considered**:
- nock / msw 攔截 HTTP：需額外套件，且 googleapis 使用內部 auth transport，攔截複雜。
- 整合測試（真實 Google）：需金鑰，違反「不在測試中帶入金鑰」要求。

---

## 新增環境變數（`.env` / `.env.example`）

| 變數名稱 | 說明 | 範例值 |
|----------|------|--------|
| `GOOGLE_SERVICE_ACCOUNT_KEY_PATH` | 服務帳戶 JSON 金鑰檔的絕對或相對路徑 | `./credentials/service-account.json` |
| `GOOGLE_DRIVE_FOLDER_ID` | 存放學習單的 Google Drive 資料夾 ID | `1AbCdEfGhIjKlMnOpQrStUvWx` |

金鑰檔本身（`.json`）不得進入版本控制；`.gitignore` 須排除 `credentials/` 目錄。
