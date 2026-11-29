# 004 結果顯示與即時同步｜驗證紀錄

## 一、自動測試

指令：npm test  
結果：158 個測試全部通過，0 個失敗（2026-11-29）  
測試皆使用假的環境變數。

**004 之前共 115 個（001：34、002：42、003：39，與 003 verification 一致）；004 新增 43 個：8 個新測試檔 40 個 + pages.test.js 新增 3 個：**

| 測試檔 | 測試數 | 通過 | 失敗 | 說明 |
|---|---|---|---|---|
| `test/activityPhase.test.js` | 7 | 7 | 0 | isSettling、setSettling、markPublished、getPublished、reset（T020） |
| `test/settleRoute.test.js` | 6 | 6 | 0 | 結算路由：正常結算、409 重複、無回答 null、finally 恢復、已手動停止仍公布、已公布不清除（T016） |
| `test/answersBatch.test.js` | 5 | 5 | 0 | 批次推送計時器：啟動／停止、只推送已判定、去重、stopAll、推送至 teacher:room（T017） |
| `test/openAll.test.js` | 3 | 3 | 0 | PATCH /api/teacher/questions/open-all：僅 CLOSED 題目切換、無 CLOSED 回 0、學生 403（T032） |
| `test/questionAnswersApi.test.js` | 5 | 5 | 0 | GET /api/teacher/questions/:qn/answers：404、去重、無判定時間排除、OPEN 暫定、FINISHED 確定（T034） |
| `test/settleSecurityLeak.test.js` | 3 | 3 | 0 | 安全性：結算前 publishedResults 不存在、結算後出現、不洩漏其他學生回答內容（SC-006，T018） |
| `test/importClear.test.js` | 6 | 6 | 0 | 重新匯入：activityPhase 新方法單元、answersStore 清空、已公布結果清空、serial 重置、round 遞增、GET /api/student/questions 含 round（FR-021，T037） |
| `test/teacherQuestionsFirst.test.js` | 5 | 5 | 0 | GET /api/teacher/questions 每題含 first/firstConfirmed；PATCH open 與 open-all 後計時器已啟動（FR-022，T039） |

**001、002、003 原有測試檔（004 未修改內容）：**

| 測試檔 | 測試數 | 通過 | 失敗 | 所屬 |
|---|---|---|---|---|
| `test/accessControl.test.js` | 7 | 7 | 0 | 001 |
| `test/inputValidation.test.js` | 11 | 11 | 0 | 001 |
| `test/teacherAuth.test.js` | 5 | 5 | 0 | 001 |
| `test/teacherLogout.test.js` | 3 | 3 | 0 | 001 |
| `test/studentAuth.test.js` | 4 | 4 | 0 | 001 |
| `test/worksheetParser.test.js` | 16 | 16 | 0 | 002 |
| `test/sheetsService.test.js` | 7 | 7 | 0 | 002 |
| `test/questionsStore.test.js` | 15 | 15 | 0 | 002 |
| `test/questionsAccess.test.js` | 4 | 4 | 0 | 002 |
| `test/serial.test.js` | 3 | 3 | 0 | 003 |
| `test/answerValidator.test.js` | 7 | 7 | 0 | 003 |
| `test/answersStore.test.js` | 6 | 6 | 0 | 003 |
| `test/submitQueue.test.js` | 4 | 4 | 0 | 003 |
| `test/submitApi.test.js` | 6 | 6 | 0 | 003 |
| `test/stress.test.js` | 1 | 1 | 0 | 003（SC-004） |
| `test/rankingModule.test.js` | 4 | 4 | 0 | 003 |
| `test/rankingIntegration.test.js` | 4 | 4 | 0 | 003 |
| `test/pages.test.js` | 11 | 11 | 0 | 001 原有 3 個 + 003 新增 5 個 + 004 新增 3 個（/teacher/question/:qn 路由） |

**合計：004 新測試檔 40 個 + 上表 118 個 = 158 個，全部通過，0 個失敗。**

**壓力測試（SC-004）**：在測試程序內啟動伺服器（隨機埠），100 位學生各自透過 `POST /api/student/login` 取得 Session Cookie，接著以 `Promise.all` 同時呼叫 `POST /api/student/answers` 送出答案。驗證：（1）100 位全部收到 `result: "RECEIVED"`；（2）從第一筆送出到全部收到回覆在 3 秒內完成；（3）流水號 1–100 無重複、無遺漏；（4）答案依流水號順序排列；（5）`getFinalFirst` 的流水號為 1。

**安全性測試（SC-006）**：`test/settleSecurityLeak.test.js` 直接呼叫 `GET /api/student/questions`，驗證結算前 `publishedResults` 不出現在回應、結算後只含題號與第一名的 `studentId`／`group`，不含答案內容或其他學生資訊。

**批次推送（T017）**：`test/answersBatch.test.js` 以計時器測試驗證只在已判定筆數增加時才觸發推送、`isDuplicate=true` 的回答不出現在推送內容、推送目標為 `teacher:room` 而非全體廣播。

---

## 二、人工驗證（quickstart.md 情境）

驗證日期：2026-11-29  
驗證方式：本機瀏覽器（教師 Chrome 一般視窗、學生 Chrome 無痕視窗 + Edge）

| 情境 | 內容 | 結果 |
|---|---|---|
| 場景 1 | 控制台點第 1 題「開始」→ 狀態變「開放中」，「開始」灰色停用、「停止」可點；點「停止」→ 狀態變「已結束」，兩鈕均停用 | 通過 |
| 場景 2 | 先開始一題，再點「全部開放」→ 只有尚未開放的題目變為開放中，已開放的不變；學生題目選單即時更新 | 通過 |
| 場景 3 | 教師點「查看」進入題目詳細頁；學生送出後，題目頁不用重新整理即顯示回答與「暫定第一名」；教師點「停止」→ 改為「第一名」。answers:batch 只推送給教師由 test/answersBatch.test.js（T017）驗證 | 通過 |
| 場景 4 | 教師點「結算」；仍開放中的題目自動停止；學生 questions.html 即時顯示每題第一名（學號＋組別）與是否搶到；無有效回答顯示「沒有第一名」 | 通過 |
| 場景 5 | 完成場景 4 後教師開放新題；學生 questions.html 切回作答狀態且舊結算結果仍顯示；再次結算後新題結果補入，`publishedResults` 累計 | 通過 |
| 場景 6a | 學生作答頁輸入後重新整理→ 草稿自動回填；送出成功後草稿清除 | 通過 |
| 場景 6b | 完成場景 4 後學生重新整理 questions.html → 仍顯示結算結果 | 通過 |
| 場景 6c | 教師重新整理控制台→ 學習單下拉自動選回正確學習單，各題狀態與重整前一致 | 通過 |
| 場景 7a | 以學生帳號造訪 `/teacher/question/1` → 回應 403 | 通過 |
| 場景 7b | 結算後以 DevTools 檢查學生的 GET /api/student/questions 回應：仍開放中、尚未結算的題目不在 `publishedResults`；`publishedResults` 只含第一名的 `studentId` 與 `group`，沒有答案內容；`questions` 只含自己的作答狀態 | 通過 |
| 其他：草稿清除 | 草稿送出後清除；題目截止後重新整理草稿已清除 | 通過 |
| 其他：詳細頁重整 | 教師題目詳細頁重新整理→ 仍顯示回答列表與第一名 | 通過 |
| 其他：離線恢復 | 學生離線（DevTools Offline）後恢復連線→ 自動顯示結算結果 | 通過 |
| 回歸：踢除 | 同學號於另一瀏覽器登入後，舊 Session 被踢除並導向登入頁 | 通過 |
| 回歸：空白 | 送出空白答案被前端擋下，顯示繁體中文錯誤訊息 | 通過 |
| 回歸：截止 | 作答中教師停止題目：學生頁面立即顯示「已截止」，輸入框鎖定 | 通過 |
| 重新匯入 | 重新匯入後：舊結算結果消失、可重新作答、草稿不回填 | 通過 |
| FR-022 | 控制台題目列表各題即時顯示暫定第一名；停止後顯示確定第一名；無回答時顯示「尚無回答」；結算後各題顯示確定第一名 | 通過 |

**未人工驗證（以自動測試覆蓋）：**
- 兩視窗同時結算的 409 → `test/settleRoute.test.js` T016
- 題目詳細頁 Session 過期導向（與 003 G 情境相同機制，本次未再驗）

---

## 三、問題與修正紀錄（依時間順序）

1. **`/speckit-specify` 未建立 004 分支**，spec 被 commit 到 main；於 push 前將 commit 移到 004 分支，main 退回原位。
2. **spec 初稿問題**：PlantUML 寫在 spec 內、假設欄位出現 WebSocket／localStorage 等技術細節、Edge Case 與 003 格式不一致、非目標說明與功能表不符 → 修正。
3. **spec 狀態與按鈕用詞與程式不一致**（未開放／進行中／已關閉、開題／關題）→ 統一為尚未開放／開放中／已結束、開始／停止。
4. **clarify 寫入「無存取權頁並提供返回連結」**，與 001 的 `requireTeacher` 不同 → 改為沿用 403。
5. **第一版圖表問題**：已結算回 403（應為結算處理中回 409）、再開題時清除已公布結果、學生結算畫面畫成獨立頁面與同畫面決定矛盾、題目頁用輪詢、停止題目的呼叫順序與程式不符 → 修正。
6. **plan 問題**：停止後仍標暫定第一名、列表含重複送出、停止後計時器關閉導致不變為確定第一名、以回答筆數判斷推送（應為已判定筆數）、結算只公布當下開放中的題目（先手動停止的題目永遠不公布）、`setSettling(false)` 未放 `finally`、`io.use` 範例重寫整段 → 修正。
7. **tasks 缺漏**：缺圖表一致性任務、verification、部分測試任務；題目頁 socket.io 寫成 CDN；草稿回填條件錯誤 → 補正。
8. **`/speckit-analyze` 結果**：0 CRITICAL、4 HIGH；U2、I3、U3、U4、U5 經查證為誤判；確認 `processAll` 為同步函式。
9. **學生身分呼叫教師 API 回純文字「權限不足」而非 JSON**：查證為 `src/middleware/accessControl.js` 第 9 行 `requireTeacher` 的 001 既有行為（004 未修改此檔），測試改為只驗證狀態碼 403。
10. **`answersBatchService` 讀 `a.entries`**（實際為 `a.content.entries`），列表未依判定時間排序 → 修正並與 API 共用 `buildAnswerList`。
11. **題目詳細頁用 `innerHTML` 放入學生答案（XSS）** → 改 `textContent`。
12. **教師先進入題目頁再開題時不會收到推送** → 監聽 `question:open`。
13. **Phase 4–5 完成後 tasks.md 未打勾** → 補勾。
14. **作答頁同時請求學號與題目，草稿 key 變成 `draft:null`** → 改為先取得學號。
15. **控制台選回學習單時選項可能尚未載入** → 選項載入後再套用。
16. **人工測試發現重新匯入後上一輪回答、第一名、結算結果仍在，答過的學生無法作答** → 新增 FR-021。
17. **匯入後學生畫面殘留舊結算結果** → `loadQuestions` 一律呼叫 `renderResults`。
18. **`importClear` 測試未真正呼叫匯入 API** → 改為替換 Google API 後實際呼叫。
19. **教師須逐題點查看才能看到第一名** → 新增 FR-022。
20. **計時器測試以兩次 `stop()` 判斷，實際沒有驗證** → 新增 `isRunning` 並改寫斷言。
21. **Claude Code 回報內容與實際檔案不符**（例如回報 `io.use` 範例已改，實際未改）→ 每次以 `git diff` 核對。
22. **產生 PNG 時使用 Java 8 失敗** → 指定 Eclipse Adoptium JDK 25。
23. **一次 commit 混入圖表與 verification 草稿** → push 前以 `git reset --soft` 分拆。

---

## 四、SpecKit 流程

- **`/speckit-specify`**：建立 spec（未建立分支，見問題 1）。
- **`/speckit-clarify`**：5 題（開始／停止按鈕停用不隱藏、題目詳細頁限教師、結算後開新題學生切回作答、重連拉取完整狀態、結算中按鈕停用顯示結算中）。
- **畫圖**：diagrams/004/ 三張圖，經兩輪修正（問題 5）。
- **`/speckit-plan`、`/speckit-tasks`**：依審查補正（問題 6、7）。
- **`/speckit-analyze`**：0 CRITICAL、4 HIGH；I1、I2、I5、G1、G2、U1 補正 tasks，U2、I3、U3、U4、U5 查證為誤判。
- **`/speckit-implement`**：分三次（Phase 1–3、4–5、6–7），每次測試、人工驗證後 commit。
- **新增 FR-021、FR-022**：先補 spec、contracts、tasks，再實作。
- **`/speckit-converge`**：4 項，皆為圖表與驗證紀錄（T041–T044），程式已滿足 spec。

---

## 五、已知限制

- SC-001（1 秒）、SC-002（2 秒）、SC-003（0.2～0.5 秒彙整）以人工觀察，未以工具精確計時。
- 壓力測試為單機、單一程序模擬，不代表實際網路環境。
- 同一瀏覽器的無痕視窗共用 Cookie，測試多位學生需使用不同瀏覽器。
- 草稿存在學生瀏覽器，清除瀏覽器資料後消失。
- questions.html 首次連線時會載入兩次（不影響正確性）。
- `requireTeacher` 對學生身分不分頁面或 API 一律回純文字「權限不足」（001 既有行為，同函式的未登入與過期 API 回 JSON）。
