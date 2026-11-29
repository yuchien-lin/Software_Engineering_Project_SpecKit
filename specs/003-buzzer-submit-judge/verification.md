# 003 搶答送出與判定｜驗證紀錄

## 一、自動測試

指令：npm test  
結果：115 個測試全部通過，0 個失敗（2026-11-29）  
測試皆使用假的環境變數，已在沒有 `.env` 的環境確認全部通過（T042）。

**001 原有（34 個）+ 002 原有（42 個）= 76 個；003 新增 39 個（8 個新測試檔 35 個 + `test/pages.test.js` 新增 4 個）：**

| 測試檔 | 測試數 | 通過 | 失敗 | 說明 |
|---|---|---|---|---|
| `test/serial.test.js` | 3 | 3 | 0 | 流水號唯一性與遞增性（T018） |
| `test/answerValidator.test.js` | 7 | 7 | 0 | 空白驗證、300 字邊界（T019） |
| `test/answersStore.test.js` | 6 | 6 | 0 | 存取、排序（T020） |
| `test/submitQueue.test.js` | 4 | 4 | 0 | FIFO 順序、`_processedSet` 去重邏輯（T021） |
| `test/submitApi.test.js` | 6 | 6 | 0 | 收件流程（session mock，T022）；含重複送出（T046） |
| `test/stress.test.js` | 1 | 1 | 0 | 壓力測試（T023、T039–T041） |
| `test/rankingModule.test.js` | 4 | 4 | 0 | 暫定 / 最終第一名邏輯（T026） |
| `test/rankingIntegration.test.js` | 4 | 4 | 0 | 排名整合測試（T030） |
| `test/pages.test.js` | 8 | 8 | 0 | 001 原有 4 個 + 003 新增 4 個（T029，/student/questions 與 /student/answer 頁面路由）；T042 補假環境變數 |

**001、002 原有測試檔（003 未修改內容，僅 T042 補假環境變數）：**

| 測試檔 | 測試數 | 通過 | 失敗 | 所屬 |
|---|---|---|---|---|
| `test/accessControl.test.js` | 7 | 7 | 0 | 001 |
| `test/inputValidation.test.js` | 11 | 11 | 0 | 001 |
| `test/teacherAuth.test.js` | 5 | 5 | 0 | 001（T042 補假環境變數） |
| `test/teacherLogout.test.js` | 3 | 3 | 0 | 001 |
| `test/studentAuth.test.js` | 4 | 4 | 0 | 001 |
| `test/worksheetParser.test.js` | 16 | 16 | 0 | 002 |
| `test/sheetsService.test.js` | 7 | 7 | 0 | 002 |
| `test/questionsStore.test.js` | 15 | 15 | 0 | 002 |
| `test/questionsAccess.test.js` | 4 | 4 | 0 | 002 |

**合計：003 表格 43 個（含 pages.test.js 全部 8 個）+ 上表 72 個 = 115 個，全部通過，0 個失敗。**

**壓力測試（T023、T039–T041）** ：在測試程序內啟動伺服器（隨機埠），100 位學生各自透過 `POST /api/student/login` 取得 Session Cookie，接著以 `Promise.all` 同時呼叫 `POST /api/student/answers` 送出答案。驗證：（1）100 位全部收到 `result: "RECEIVED"`；（2）從第一筆送出到全部收到回覆在 3 秒內完成；（3）流水號 1–100 無重複、無遺漏；（4）答案依流水號順序排列（前 100 筆流水號完全遞增）；（5）存入順序與排名順序皆依流水號遞增，`getFinalFirst` 的流水號為 1（T040）。

**同一學生重複送出（T046）**：路由處理函式測試（模擬 req／res，略過 requireStudentApi）。同一學生連續呼叫兩次 POST /api/student/answers，驗證：（1）兩次皆回 `{ ok: true, result: 'RECEIVED' }`；（2）執行 `submitQueue.processAll()` 後，`answersStore.getAllByQuestion` 有 2 筆，第二筆（serialNumber 較大）`isDuplicate` 為 `true`；（3）`answersStore.getRanking` 中該學生只出現 1 次，為 serialNumber 較小的第一筆。

**第一名判定（T030）**：直接操作 store 的整合測試，涵蓋四個情境：依序送出後第一名為最先送出者、同一學生送出兩次只採第一筆、同組兩位學生各自送出後第一名 group 正確、關題時佇列已空仍能確定第一名。

---

## 二、人工驗證（quickstart.md 情境）

| 情境 | 內容 | 結果 |
|---|---|---|
| A | 教師開題後學生在等待畫面自動跳轉至題目選單（2 秒內，SC-001） | 通過 |
| B | 學生進入開放題目作答頁，填寫後點擊「搶答！」，收到「已送出」 | 通過 |
| C | 題組作答；輸入超過 300 字顯示繁體中文錯誤，第一小題空白顯示繁體中文錯誤 | 通過 |
| D | 學生作答中教師停止題目：學生頁面立即顯示「已截止」，輸入框鎖定 | 通過 |
| F | 重新整理後狀態恢復：已送出者顯示「已送出」；尚未送出者回到可作答狀態，輸入框為空（草稿保留屬 004） | 通過 |
| — | 作答中教師開放另一題：作答頁面不受干擾，待送出後回到題目選單再點擊新題 | 通過 |
| E-1 | 伺服器無回應（開發者工具自訂延遲 10000 ms）：4 個請求（原始 + 3 次重送）、間隔約 3 秒、約第 12 秒顯示「連線中斷，請重新整理頁面」且輸入框答案保留 | 通過 |
| E-2 | 離線（開發者工具 Offline）：4 個請求、間隔約 3 秒、約第 9 秒顯示「連線中斷，請重新整理頁面」且輸入框答案保留 | 通過 |
| G | Session 過期（測試時暫時將 Session 有效期改為 2 分鐘，測完以 `git restore` 還原）：送出時被擋下並導向登入頁，顯示過期訊息；修正後教師控制台與學生所有頁面（含學生視窗在背景）都自動導向登入頁 | 通過 |
| H | 重複送出只採第一筆：無法從畫面觀察第一名，以 `test/submitApi.test.js`（T046）驗證 | 測試通過 |
| I | 同組兩位學生各自送出：無法從畫面觀察第一名，以 `test/rankingIntegration.test.js`（T030）驗證 | 測試通過 |
| K | 壓力測試（`node --test test/stress.test.js`）：100 位學生全部 RECEIVED，3 秒內完成，流水號無重複無遺漏 | 通過 |
| SC-001 | 開題後 2 秒內所有已連線學生跳轉：人工驗證情境 A | 通過 |
| SC-003 | 人工驗證情境 B：點擊後目視立即鎖定並顯示傳送中，未以工具計時 | 通過 |

驗證日期：情境 A、B、C、D、F 與作答中開新題為 2026-11-28；情境 E-1、E-2、G、K 為 2026-11-29；驗證方式：本機瀏覽器（教師一般視窗、學生無痕視窗）

---

## 三、問題與修正紀錄（依時間順序）

1. **頁面路由缺漏**：Cannot GET /student/questions → 補路由與測試（T028、T029）
2. **關題後學生端未同步**：已截止狀態未即時更新 → 補 `question:finish` Socket.IO 推送
3. **AI 以 PowerShell Out-File 寫入 tasks.md 造成中文亂碼** → git 還原後改用檔案編輯工具；之後一律禁止以 PowerShell 寫入檔案
4. **commit 訊息宣稱「確定第一名」但尚未驗證** → amend 改為「判定結果待測試驗證」，之後補整合測試 T030
5. **AI 回報分檔測試數字加總 109 不等於 114** → 改為逐檔執行讀取實際摘要
6. **網路斷線時「連線中斷」訊息替換整個作答區，答案消失** → 改以額外區塊顯示（T031）
7. **AI 插入 T031 時切斷 T029 的內容並接到 T031 後面（未 commit 前發現）** → 依 git HEAD 版本修正
8. **spec FR-013a 寫「不預填暫存答案」與功能表「重新整理後回到原本狀態（包含未送出答案）」衝突** → 經 `/speckit-clarify` 確認暫存由 004 實作，003 不預填
9. **T027 打勾但圖表比對不完整，AI 回報時序圖一致但實際不一致** → 改回未完成，逐一核對三張圖後修正（T043–T045）
10. **伺服器無回應時重送間隔為 6 秒**（逾時 3 秒後又等 3 秒）→ 改為每次固定 3 秒間隔（T032）
11. **學生換頁後收不到 Session 過期通知**（舊頁面連線較晚斷線，誤刪新頁面的連線紀錄）；**教師控制台沒有過期通知** → T033、T034
12. **學生頁面收到過期通知時以 alert 提示**，視窗在背景時延後顯示 → 改為直接導向登入頁（T035）
13. **文件與程式不一致**（`updateProvisionalRanking` 為空函式、頁面路由、Socket.IO 前端行為、quickstart 排序驗證、測試清單等）→ T036–T038
14. **壓力測試實際直接呼叫 store 依序執行，未經 HTTP 路由**，與文件描述不符 → 改寫為經 HTTP 路由同時送出並補強順序驗證（T039–T041）
15. **pages.test.js、teacherAuth.test.js 缺少兩個 GOOGLE 假環境變數**，本機因 dotenv 讀到真實 `.env` 才通過，乾淨環境會失敗 → 補齊假值（T042）
16. **`/speckit-analyze` 指出重複送出缺少路由層測試等** → T046、T047；修正過程中 AI 編輯把 T045～T047 的內容弄亂，以 git 還原後重新修改
17. **AI 回報內容與實際檔案不符**（例如回報類別圖加入 `BuzzerService`，實際沒有）→ 每次都讀實際檔案核對，不只看回報
18. **並發規模**：規格假設最多 100 人，以壓力測試在程式內模擬驗證；Demo 只需教師加至少 2 組學生

---

## 四、SpecKit 流程

- **`/speckit-clarify`**：第一次誤帶文字指示（R3 寫不需加文字），修正用法後再執行一次，無新問題。
- **`/speckit-analyze`**：本次修正階段執行三次。第一次 2 項 LOW；文件修正後第二次 0 項；最後一次 0 CRITICAL、0 HIGH、3 MEDIUM、5 LOW，處理 C1–C3、B1、I2，B2、A1、I1 評估後不改（與 001、002 一致）。
- **`/speckit-converge`**：執行一次，結果 Converged，0 項缺漏（27 FRs、6 SCs、6 US acceptance scenarios、7 Constitution 原則全部滿足）。
- **設計決定**：`requireStudentApi` 對 API 路由回 401 JSON 並附 `redirect` 欄位，由前端自行導向；與教師 API 的 403 不同（學生頁面依 `redirect` 值自動導向登入頁）。

---

## 五、已知限制

- 未送出答案在重新整理後不保留，由 004 實作。
- 第一名畫面屬 004，目前以 `test/rankingIntegration.test.js`（T030）驗證判定正確性。
- 傳送中教師關題時，學生頁面會先顯示「已截止」，收到伺服器回覆後再依回覆更新。
- 壓力測試為單機、單一程序模擬，不代表實際網路環境。
- SC-001、SC-003 未以自動化計時測試驗證，以人工驗證確認。
