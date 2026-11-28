# 技術研究報告：登入驗證

**功能**: 登入驗證
**日期**: 2026-11-27
**藍圖來源**: diagrams/001/001-component.puml、diagrams/001/001-class.puml、diagrams/001/001-sequence.puml

---

## 決策 1：Session 管理機制

**決策**：使用 `express-session`（固定版本）+ 伺服器記憶體內建 MemoryStore，以 HttpOnly Cookie 傳遞 Session ID。Session 資料中存入 `expiresAt`（建立時間 + 4 小時），到期判斷由存取控制中介層在伺服器端執行；Cookie `maxAge` 設為 24 小時，使 Cookie 存活時間長於 Session 實際有效期，確保伺服器能區分「Cookie 不存在（未登入）」與「Session 資料存在但已過期（登入已過期）」兩種情況。

**理由**：
- 符合規格「Session 保存在伺服器記憶體中，以 HttpOnly Cookie 識別」
- 若僅依賴 `cookie.maxAge = 4h`，Cookie 到期後瀏覽器直接刪除，伺服器無法區分「未登入」與「登入已過期」，FR-015 與 SC-005 的「登入已過期，請重新登入」訊息將無從觸發
- 伺服器端 `expiresAt` 比對是業界常見做法，能同時支援主動登出與過期偵測
- HttpOnly Cookie 防止前端 JavaScript 讀取 Session ID，符合原則 3（機敏資料保護）

**替代方案考量**：
- JWT (Stateless)：需要在前端儲存 token，HttpOnly Cookie + JWT 組合複雜度較高，且重新整理時需額外處理失效邏輯，不採用
- 資料庫 Session 儲存（如 connect-redis）：本專案為 localhost 單機，不需分散式儲存，不採用

**套件**：`express-session`（npm, MIT 授權）

---

## 決策 2：教師帳號密碼比對

**決策**：從 `.env` 讀取帳號（`TEACHER_ACCOUNT`）與密碼（`TEACHER_PASSWORD`），先以 `crypto.createHmac('sha256', sessionSecret).update(value).digest()` 將輸入值與儲存值分別雜湊為相同長度的 Buffer，再以 `crypto.timingSafeEqual` 進行時間常數比較，防止時序攻擊。

**理由**：
- `crypto.timingSafeEqual` 要求兩個 Buffer 長度完全相同，若直接比對使用者輸入與環境變數原始字串，長度不一致時會拋出 `ERR_CRYPTO_TIMINGSAFEEQUAL_LENGTH` 錯誤，導致系統回傳 500 而非統一的「帳號或密碼錯誤」
- 以 HMAC-SHA256 雜湊後，兩邊輸出均為固定 32 bytes，徹底消除長度不等問題，同時保留時序安全比對的防護
- `crypto` 為 Node.js 內建模組，不需額外套件

**替代方案考量**：
- 先比較長度再呼叫 `timingSafeEqual`：若長度不符直接 return false，但此做法本身洩漏長度資訊（時序差異），不採用
- bcrypt：適用於資料庫儲存的密碼雜湊，本專案為靜態環境變數，不需要，不採用

---

## 決策 3：前端即時狀態更新（等待畫面）

**決策**：引入 Socket.IO（固定版本）作為即時通訊基礎建設。本子功能中初始化 Socket.IO Server，學生等待畫面連接後等待 `question:open` 事件。實際的題目開放推播邏輯由後續子功能定義（依組件圖標註）。

**理由**：
- 規格 FR-010 要求等待畫面自動感知題目開放狀態，需要即時推播機制
- Socket.IO 與 Express 整合簡單，支援重連機制，適合課堂環境
- 此子功能只需完成「連線 → 等待 → 收到事件後跳轉」的前端監聽框架，推播觸發由後續子功能補充

**替代方案考量**：
- Server-Sent Events (SSE)：單向推播，不需要雙向通訊，但 Socket.IO 後續擴充性更好，採用 Socket.IO
- 輪詢（Polling）：增加不必要的伺服器負擔，不採用

**套件**：`socket.io`（npm, MIT 授權）

---

## 決策 4：Socket.IO 與學生離線偵測（FR-018）

**決策**：監聽 Socket.IO `disconnect` 事件，當學生端斷線時將該學生的連線狀態更新為「離線」。Session 本身不受影響，保留至 4 小時到期。

**理由**：
- FR-018 指定關閉分頁後 Session 保留，重新開啟按重新連線處理
- Socket.IO disconnect 事件能即時偵測分頁關閉，區分「離線」與「有 Session 但未連線」兩種狀態

---

## 決策 5：Log 策略

**決策**：僅使用 `console.log` / `console.error` 輸出至主控台。禁止記錄密碼（`TEACHER_PASSWORD`）與 Session ID（`req.sessionID`、Cookie 值）。

**理由**：符合規格「Log 只輸出到主控台，不得記錄密碼或 Session 識別碼」及原則 3

---

## 決策 6：外部套件清單

| 套件 | 版本（固定） | 用途 | 來源 | 授權 |
|------|------------|------|------|------|
| express | 4.22.3 | HTTP 伺服器與路由 | npm | MIT |
| express-session | 1.19.0 | Session 管理 | npm | MIT |
| socket.io | 4.8.1 | 即時雙向通訊 | npm | MIT |
| dotenv | 16.4.7 | 讀取 .env 環境變數 | npm | BSD-2-Clause |

**安全性檢查**：安裝後 MUST 執行 `npm audit`，確認無 high/critical 等級漏洞後方可繼續實作。

**Node.js 內建模組（無需安裝）**：`crypto`（時間常數比較）、`node:test`（測試）

---

## 無 NEEDS CLARIFICATION 項目

所有技術選擇均由使用者在規劃輸入中明確指定，無待解析的歧義。
