# Tasks: 登入驗證

**輸入**: `specs/001-login-auth/`（plan.md、spec.md、data-model.md、contracts/、research.md、quickstart.md）

**格式**: `[ID] [P?] [Story?] 描述（含檔案路徑）`

- **[P]**: 可平行執行（操作不同檔案，無相依未完成任務）
- **[Story]**: 對應 spec.md 使用者故事編號（US1–US4）

---

## Phase 1：Setup（專案初始化）

**目的**：建立專案目錄結構與設定環境

- [x] T001 建立 `src/`、`src/middleware/`、`src/routes/`、`src/services/`、`src/store/`、`public/teacher/`、`public/student/`、`test/` 目錄結構（依 plan.md 專案結構）
- [x] T002 建立 `package.json`，宣告相依套件固定版本：express@4.22.3、express-session@1.19.0、socket.io@4.8.1、dotenv@16.4.7（來源：npm，授權見 research.md 決策 6；npm audit 後升級至安全版本）；於 `"scripts"` 設定 `"start": "node src/server.js"` 與 `"test": "node --test"`；執行 `npm install`
- [x] T003 安裝完成後執行 `npm audit`，確認無 high/critical 等級漏洞後再繼續
- [x] T004 [P] 建立 `.env.example`，列出 `TEACHER_ACCOUNT`、`TEACHER_PASSWORD`、`SESSION_SECRET` 三個鍵但不填入真實值；建立 `.env` 並填入本機測試用值（`.env` 加入 `.gitignore`）
- [x] T005 建立 `src/config.js`：啟動時讀取 `process.env.TEACHER_ACCOUNT`、`TEACHER_PASSWORD`、`SESSION_SECRET`；任一缺失則輸出錯誤訊息（不含值本身）並呼叫 `process.exit(1)`（需在 T002 npm install 完成後方可執行）

**Checkpoint**：專案可執行 `node src/server.js` 而不報錯（伺服器尚未啟動亦可，能讀到環境變數即通過）

---

## Phase 2：Foundational（阻斷性前置作業）

**目的**：所有使用者故事共用的核心基礎設施；**此 Phase 完成前不得開始任何 US**

- [x] T006 建立 `src/store/students.js`：匯出 `students` Map（key: studentId 字串、value: `{ studentId, group, connectionStatus, firstLoginAt }`）；匯出 CRUD 輔助函式（`get`、`set`、`delete`）
- [x] T007 [P] 建立 `src/services/sessionManager.js`：實作 `createSession(req, userId, role)`（寫入 `req.session.userId`、`req.session.role`、`req.session.expiresAt = Date.now() + 4 * 3600 * 1000`）；實作 `destroySession(req)`；實作 `destroyByUserId(sessionStore, userId, cb)`（使用 `sessionStore.all(callback)` 非同步 API 取得所有 Session 後，篩選 `session.userId === userId` 的項目，逐一呼叫 `sessionStore.destroy(sid, cb)` 踢除；禁止直接存取 `store.sessions` 內部屬性，該屬性為非公開 API，升級後可能靜默失效）
- [x] T008 [P] 建立 `src/services/inputValidator.js`（對應組件圖「輸入格式驗證模組」）：實作 `validateStudentId(val)` → `{ ok, error }`（規則：trim 後不可空白；`val.length ≤ 10`，否則傳回「學號長度不可超過 10 個字」）；實作 `validateGroup(val)` → `{ ok, error }`（規則：`Number.isInteger(Number(val)) && Number(val) >= 1`，否則傳回「組別必須為正整數」）；實作 `validateTeacherFields(account, password)` → `{ ok, error }`（規則：兩欄均 trim 後不可空白，否則傳回「請填寫帳號與密碼」）
- [x] T009 建立 `src/server.js`：初始化 Express app、express-session（`cookie.httpOnly: true`、`cookie.maxAge: 24 * 3600 * 1000`、`resave: false`、`saveUninitialized: false`）、Socket.IO server；掛載 `public/` 靜態目錄；設定 JSON body-parser；啟動 `localhost:3000`
- [x] T010 建立 `src/middleware/accessControl.js`（對應組件圖「存取控制中介層」）：實作 `requireTeacher(req, res, next)` — （1）無 Session（`!req.session.userId`）→ `res.redirect('/teacher/login')`；（2）`session.role === 'student'` → `res.status(403).send('權限不足')`；（3）`Date.now() > session.expiresAt` → `res.redirect('/teacher/login?expired=1')`（登入頁偵測 `?expired=1` 顯示「登入已過期，請重新登入」，見 T013）；（4）有效教師 Session → `next()`；實作 `requireStudent(req, res, next)` — （1）無 Session（`!req.session.userId`）→ `res.redirect('/student/login')`（靜默導向，不顯示過期訊息）；（2）`Date.now() > session.expiresAt` → `res.redirect('/student/login?expired=1')`；（3）有效學生 Session → `next()`

**Checkpoint**：`src/server.js` 可啟動，`/teacher/login` 與 `/student/login` 路徑可回應（即使頁面尚未實作）

---

## Phase 3：US1 — 教師帳號密碼登入（Priority: P1）🎯 MVP

**Goal**：教師可透過獨立入口輸入帳號密碼登入控制台；錯誤時顯示統一訊息。

**Independent Test**：
1. 以正確帳密存取 `POST /api/teacher/login` → 收到 200 + Session Cookie
2. 以錯誤帳密存取 → 收到 401 + 訊息「帳號或密碼錯誤」
3. 以空白欄位存取 → 收到 400 + 訊息「請填寫帳號與密碼」
4. 開啟 `http://localhost:3000/teacher/login`，肉眼確認前端驗證錯誤訊息正確顯示

### 測試（US1）

- [x] T033 [P] [US1] 建立 `test/teacherAuth.test.js`：使用 `node:test`，測試 `teacherAuth.verifyTeacher`：（1）正常案例：正確帳號+密碼 → true；（2）邊界案例：帳號正確但密碼錯誤 → false；（3）帳號錯誤 → false；（4）帳號或密碼為空字串 → false，不拋出例外（依原則 5，需正常案例與邊界案例各至少 1 個）

### 實作（US1）

- [x] T011 [US1] 建立 `src/services/teacherAuth.js`（對應組件圖「教師驗證模組」）：實作 `verifyTeacher(account, password)` → boolean；使用 `crypto.createHmac('sha256', sessionSecret).update(val).digest()` 分別雜湊輸入值與環境變數值至相同長度後，以 `crypto.timingSafeEqual` 比對，防止時序攻擊及長度不等錯誤（見 research.md 決策 2）；比對失敗回傳 false，不拋出例外
- [x] T012 [US1] 建立 `src/routes/teacher.js`：掛載 `POST /api/teacher/login`（呼叫 `inputValidator.validateTeacherFields` → `teacherAuth.verifyTeacher` → `sessionManager.createSession`）；掛載 `GET /teacher/console`（套用 `accessControl.requireTeacher`，回傳 `public/teacher/console.html`）；在 `src/server.js` 中掛載此路由
- [x] T013 [P] [US1] 建立 `public/teacher/login.html`：表單含帳號欄位、密碼欄位、送出按鈕；前端 JS 驗證兩欄均非空白，空白時顯示「請填寫帳號與密碼」且不送出請求；送出後顯示後端傳回的錯誤訊息；頁面載入時檢查 URL query string 若含 `?expired=1` 則顯示「登入已過期，請重新登入」（與 T010 `requireTeacher` expired 分支對應）
- [x] T014 [P] [US1] 建立 `public/teacher/console.html`：顯示控制台標題與「登出」按鈕（按鈕功能由 US4 T027 實作）；此 task 只建立靜態骨架

**Checkpoint（US1 完成）**：
- `npm test` 中 teacherAuth 測試全數通過
- 教師以正確帳密登入後看到控制台頁面
- 錯誤帳密顯示「帳號或密碼錯誤」
- 空白欄位顯示「請填寫帳號與密碼」

---

## Phase 4：US2 — 教師控制台存取保護（Priority: P1）

**Goal**：存取控制台的請求依身分有三種不同處理方式（未登入、學生角色、已過期），學生 Session 無法進入控制台。

**Independent Test**（依 quickstart.md 情境 3、4）：
1. 未登入直接 GET `/teacher/console` → 302 重新導向 `/teacher/login`
2. 學生 Session GET `/teacher/console` → 403 顯示「權限不足」
3. 偽造過期 Session GET `/teacher/console` → 302 重新導向 `/teacher/login?expired=1`，登入頁顯示「登入已過期，請重新登入」

### 測試（US2）

- [x] T015 [P] [US2] 建立 `test/accessControl.test.js`：使用 `node:test`，測試 `requireTeacher` 中介層的三個分支：（1）無 Session → redirect `/teacher/login`；（2）student 角色 Session → 403；（3）`expiresAt` 已過 → redirect `/teacher/login?expired=1`；（4）有效教師 Session → 呼叫 `next()`；正常案例與邊界案例各至少 1 個（依原則 5）

### 實作（US2）

- [x] T016 [US2] 確認 T010 `accessControl.requireTeacher` 的三向分支邏輯完整（此 task 可在 T010 完成後直接驗證，無需新增程式碼）；若 T015 測試失敗則修正 `src/middleware/accessControl.js`

**Checkpoint（US2 完成）**：
- `npm test` 中 accessControl 測試全數通過
- quickstart.md 情境 3、4 手動驗證通過

---

## 修正：頁面路由（人工驗證發現）

- [x] T036 在 `src/routes/teacher.js` 加入 `GET /teacher/login` 路由（伺服 `public/teacher/login.html`）；在 `src/server.js` 加入 `GET /student/login` 路由（伺服 `public/student/login.html`，Phase 5 student router 建立後整合）；建立 `public/student/login.html` 佔位頁（T021 實作完整版本時覆寫）
- [x] T037 [P] 建立 `test/pages.test.js`：整合測試，以實際 HTTP 請求驗證 `GET /teacher/login`、`GET /student/login` 回應 200 text/html，`GET /teacher/console`（無 Session）回應 302；使用 `before`/`after` 管理伺服器生命週期（port 0 避免衝突）

---

## Phase 5：US3 — 學生學號與組別登入（Priority: P2）

**Goal**：學生可輸入學號與組別進入等待畫面；畫面顯示學號與「等待老師發布題目」。

**Independent Test**（依 quickstart.md 情境 5、6）：
1. POST `/api/student/login` 傳入有效學號+組別 → 200 + Session Cookie
2. 學號空白 → 400「請輸入學號」；學號超過 10 字 → 400「學號長度不可超過 10 個字」
3. 組別 `0` 或 `-1` 或 `abc` → 400「組別必須為正整數」
4. GET `/student/waiting` 加入有效 Session → 200 顯示學號

### 測試（US3）

- [x] T017 [P] [US3] 建立 `test/inputValidation.test.js`：使用 `node:test`，測試 `inputValidator.validateStudentId`（空白、恰好 10 字、11 字）與 `validateGroup`（1、0、-1、`'abc'`、1.5）；正常案例與邊界案例各至少 1 個（依原則 5）
- [x] T018 [P] [US3] 建立 `test/studentAuth.test.js`：使用 `node:test`，測試 `studentAuth.loginOrReconnect`：（1）首次登入建立學生紀錄；（2）相同學號+組別重新連線（作答紀錄保留）；（3）相同學號+不同組別 → 傳回錯誤附原組別

### 實作（US3）

- [x] T019 [US3] 建立 `src/services/studentAuth.js`（對應組件圖「學生驗證模組」）：實作 `loginOrReconnect(studentId, group, sessionStore, req)` → `{ ok, studentId, group, reconnected, error, registeredGroup }`；邏輯：學號不存在 → 建立紀錄（`connectionStatus: 'waiting'`、`firstLoginAt: now`）→ createSession；學號已存在且 group 相同 → destroyByUserId → createSession（作答紀錄保留，不刪除 students Map 中的紀錄）；學號已存在且 group 不同 → 回傳 `{ ok: false, error: '此學號已登記為第 N 組，不可換組', registeredGroup: N }`
- [x] T020 [US3] 建立 `src/routes/student.js`：掛載 `POST /api/student/login`（呼叫 `inputValidator` → `studentAuth.loginOrReconnect`）；掛載 `GET /student/waiting`（套用 `accessControl.requireStudent`，回傳 `public/student/waiting.html`）；在 `src/server.js` 中掛載此路由
- [x] T021 [P] [US3] 建立 `public/student/login.html`：表單含學號欄位、組別欄位、送出按鈕；前端 JS 在送出前驗證：學號非空白；學號長度 ≤ 10 字；組別為正整數（≥ 1）；顯示對應錯誤訊息（見 spec.md FR-008）；送出後顯示後端傳回的錯誤訊息
- [x] T022 [P] [US3] 建立 `public/student/waiting.html`：顯示學生學號（從後端取得）與「等待老師發布題目」文字；初始化 Socket.IO 客戶端連線；監聽 `question:open` 事件（FR-010 框架：此版本收到後只顯示 console.log，自動跳轉至作答畫面遞延至後續子功能，本子功能不驗證跳轉行為）；監聽 `session:kicked` 事件 → 顯示「此帳號已從其他裝置登入」並重新導向 `/student/login`；監聽 `session:expired` 事件 → 顯示「登入已過期，請重新登入」並重新導向 `/student/login`（配合 T035）

**Checkpoint（US3 完成）**：
- `npm test` 中 inputValidation、studentAuth 測試全數通過
- quickstart.md 情境 5、6 手動驗證通過

---

## Phase 6：US4 — 學生重新連線與 Session 管理（Priority: P2）

**Goal**：同學號再次登入視為重新連線（保留作答紀錄、不可換組）；多裝置踢除舊 Session；Socket.IO 離線偵測；教師登出不影響學生；重新整理維持登入。

**Independent Test**（依 quickstart.md 情境 7、8、9、10）：
1. 同學號+同組別二次登入 → 舊分頁顯示「此帳號已從其他裝置登入」；新分頁進入等待畫面
2. 同學號+不同組別 → 顯示「此學號已登記為第 N 組，不可換組」
3. 教師登出後 GET `/teacher/console` → 302；學生等待畫面保持不變
4. 教師登入後 F5 → 仍在控制台（Session 未消失）

### 測試（US4）

- [x] T023 [P] [US4] 在 `test/studentAuth.test.js` 補充：同學號從第二個裝置登入 → 舊 Session 被踢除、新 Session 建立；作答紀錄（students Map 中的既有資料）保留
- [x] T034 [P] [US4] 建立 `test/teacherLogout.test.js`：使用 `node:test`，測試 `teacherLogout.logout`：（1）正常案例：有效教師 Session 呼叫 logout → Session 失效、回傳 `{ ok: true }`；（2）邊界案例：logout 後再次呼叫 logout（Session 已消失）→ 不拋出例外；確認學生 students Map 不受教師登出影響（依原則 5）

### 實作（US4）

- [x] T024 [US4] 在 `src/server.js` 中設定 Socket.IO 連線驗證（`io.use` 中介層）：握手時驗證 Session 有效且角色=學生；無效則呼叫 `next(new Error('未授權'))`；有效則將 `studentId` 附加至 `socket.data.studentId`
- [x] T025 [US4] 實作 Socket.IO `connection` 事件處理：連線後更新對應學生 `connectionStatus = 'waiting'`（`src/store/students.js`）；實作 `disconnect` 事件 → 更新 `connectionStatus = 'offline'`（Session 保留，不刪除）；實作 `session:kicked` 推播：在 `studentAuth.loginOrReconnect` 踢除舊 Session 前，向舊 Socket 發送 `{ reason: '此帳號已從其他裝置登入' }` 後斷線（使用 `src/store/sockets.js` 維護 `studentId → socket` 的 Map，見 plan.md 專案結構）
- [x] T035 [US4] 在 `src/server.js` 中新增 Socket.IO 連線中 Session 到期推播：啟動後設定每 60 秒執行一次的定時器（`setInterval`），遍歷 `src/store/sockets.js` 中所有已連線的 `studentId → socket` 項目，對每個 socket 以 `sessionStore.get(socket.sessionId, cb)` 取得 Session 資料，若 `Date.now() > session.expiresAt` 或 Session 已消失，則向該 socket 發送 `session:expired` 事件（payload: `{ reason: '登入已過期，請重新登入' }`）後斷線（覆蓋 FR-015 在 Socket.IO 連線期間的到期通知需求）
- [x] T026 [US4] 建立 `src/services/teacherLogout.js`（對應組件圖「教師登出模組」）：實作 `logout(req, res)` → 呼叫 `sessionManager.destroySession(req)` 後 `res.json({ ok: true })`；不影響學生 Session（僅操作教師自身 Session）
- [x] T027 [US4] 在 `src/routes/teacher.js` 掛載 `POST /api/teacher/logout`（套用 `requireTeacher`，呼叫 `teacherLogout.logout`）；更新 `public/teacher/console.html` 的「登出」按鈕，`fetch POST /api/teacher/logout` 成功後重新導向 `/teacher/login`

**Checkpoint（US4 完成）**：
- `npm test` 中 teacherLogout 測試全數通過
- quickstart.md 情境 7、8、9、10 手動驗證通過
- 教師重新整理後仍在控制台

---

## Phase 7：Polish & Cross-Cutting Concerns

**目的**：整合驗證與品質收尾

- [x] T028 [P] 執行 `npm test`，確認所有測試通過；回報測試指令與結果（依原則 5）
- [x] T029 [P] 執行 quickstart.md 全部 10 個手動驗證情境，逐一確認通過
- [x] T030 [P] 確認 `.env` 已列入 `.gitignore`；確認 Log 輸出不含 `TEACHER_PASSWORD` 或 Session ID（依原則 3）
- [x] T031 程式碼、文件、圖表（diagrams/001/001-*.puml）三方一致性確認（依原則 1、6）：（1）檢查 `src/services/` 下 6 個模組名稱與 diagrams/001/001-component.puml 組件名稱對應；（2）檢查 diagrams/001/001-class.puml 中的方法簽名（`verifyTeacher`、`loginOrReconnect`、`destroyByUserId`、`requireTeacher` 等）與實際程式碼函式名稱一致；（3）確認 diagrams/001/001-sequence.puml 的 Session 踢除流程（同裝置登入）與 `studentAuth.loginOrReconnect` → `destroyByUserId` → `createSession` 實際呼叫順序一致；（4）確認時序圖教師三向存取控制分支與 `requireTeacher` 實作一致
- [x] T032 [P] 確認所有介面文字、程式碼註解使用繁體中文（依原則 7）

---

## Phase 8：首頁（新增需求）

**目的**：實作系統首頁，讓使用者能從 `GET /` 選擇登入入口

- [x] T038 在 `specs/001-login-auth/spec.md` 功能需求新增 FR-019：`GET /` 首頁 MUST 顯示「學生登入」與「教師登入」兩個按鈕，分別導向 `/student/login` 與 `/teacher/login`；首頁不需要登入即可存取
- [x] T039 [P] 更新 `diagrams/001/001-component.puml`，在前端套件中新增「系統首頁」組件（`HomePage`），並加入導向 `TeacherLoginPage` 與 `StudentLoginPage` 的關聯箭頭；重新產生 PNG（`java -jar plantuml.jar "./diagrams/001/001-*.puml"`）
- [x] T040 [P] 更新 `specs/001-login-auth/plan.md` 專案結構，在 `public/` 加入 `index.html`；在 `test/` 加入 `pages.test.js`
- [x] T041 建立 `public/index.html`：顯示「課堂搶答系統」標題、「學生登入」按鈕（`href="/student/login"`）、「教師登入」按鈕（`href="/teacher/login"`）；Express `express.static` 中介層自動提供此靜態檔案，無需額外路由
- [x] T042 在 `test/pages.test.js` 新增測試：`GET /` → 200 text/html（首頁）

---

## 修正：圖表與文件一致性（人工檢查補正）

**目的**：T031 打勾時圖表仍使用中文代稱而非程式函式名稱，人工檢查發現後補正文件；不改程式碼。

- [x] T043 在 `specs/001-login-auth/tasks.md` 新增本區段（此任務）
- [x] T044 [P] 改寫 `diagrams/001/001-class.puml`：以程式實際類別與函式名稱替換中文代稱（inputValidator、validateStudentId、validateGroup、validateTeacherFields；teacherAuth、verifyTeacher；studentAuth、loginOrReconnect；sessionManager、createSession、destroySession、destroyByUserId；accessControl、requireTeacher、requireStudent；teacherLogout、logout；students store、sockets store）；刪除程式中不存在的方法；重新產生 PNG
- [x] T045 [P] 改寫 `diagrams/001/001-component.puml`：組件名稱改用程式實際模組名稱（inputValidator.js 等），刪除程式中沒有的方法描述
- [x] T046 [P] 更新 `specs/001-login-auth/contracts/http-routes.md`：教師登出無 Session 改為 403「請先登入」；控制台 Session 過期改為 302 /teacher/login?expired=1；補上 GET /api/student/me
- [x] T047 [P] 更新 `specs/001-login-auth/contracts/socketio-events.md`：連線驗證改為握手時 io.use 拒絕；補上 session:expired 事件；斷線處理改為 socket.data.studentId；question:open 標註 003 payload
- [x] T048 [P] 更新 `specs/001-login-auth/data-model.md`：刪除 Session 的 createdAt（程式未儲存）；connectionStatus 的 answering 加注「目前尚未實作，由後續子功能處理」
- [x] T049 [P] 在 `specs/001-login-auth/verification.md` 問題與修正紀錄新增第 7 條

**二次補正（人工核對 T043–T049 後發現）**

- [x] T050 改寫 `diagrams/001/001-sequence.puml`：所有後端參與者改用程式實際模組名稱（routes/teacher.js、routes/student.js、inputValidator、teacherAuth.verifyTeacher、studentAuth.loginOrReconnect、sessionManager、accessControl.requireTeacher/requireStudent、teacherLogout.logout）；流程依程式實際呼叫順序（前端頁面先連到路由，路由再呼叫服務）；重新產生 PNG
- [x] T051 修正 `diagrams/001/001-class.puml`：（1）刪除 `teacherAuth → sessionManager` 關係（createSession 由 routes/teacher.js 呼叫）；（2）刪除 `accessControl → sessionManager` 關係（accessControl 直接讀 req.session，不呼叫 sessionManager）；（3）新增 routes/teacher.js 與 routes/student.js 類別及其呼叫關係；（4）`destroyByUserId` 改為回傳 Promise（`destroyByUserId(sessionStore, userId): Promise`）；（5）刪除 AnswerRecord 欄位，改為備註「作答紀錄由 003 的 Answer 定義」
- [x] T052 修正 `diagrams/001/001-component.puml`：（1）新增 routes/teacher.js、routes/student.js 組件；（2）前端登入頁先連到路由再到服務模組；（3）刪除 `accessControl → SessionStore` 關係（accessControl 讀 req.session，非直接存取 MemoryStore）
- [x] T053 在 `specs/001-login-auth/verification.md` 更新第 7 條，將時序圖納入範圍並更新任務編號

**三次補正（人工核對 T050–T053 後發現）**

- [x] T054 [P] 修正 `specs/001-login-auth/contracts/http-routes.md`：GET /api/student/me 成功回應改為程式實際的 `{ "ok": true, "studentId": "...", "group": N }`
- [x] T055 [P] 修正 `specs/001-login-auth/data-model.md`：（1）踢除規則改為 `sessionManager.destroyByUserId(sessionStore, studentId)`；（2）狀態轉換「題目開放 → answering」補注「目前尚未實作，由後續子功能處理」
- [x] T056 [P] 修正 `diagrams/001/001-class.puml`：（1）routes/teacher.js 補 GET /teacher/login；（2）routes/student.js 補 GET /student/login；（3）新增 TRouter → accessControl、SRouter → accessControl 的使用關係；重新產生 PNG
- [x] T057 [P] 在 `specs/001-login-auth/verification.md` 四、已知限制新增教師端 FR-015 部分符合說明

---

## 相依關係與執行順序

### Phase 相依

- **Phase 1（Setup）**：無相依，立即可開始
- **Phase 2（Foundational）**：依賴 Phase 1 完成，**阻斷所有 US**
- **Phase 3（US1）**：依賴 Phase 2
- **Phase 4（US2）**：依賴 Phase 2（T010 `requireTeacher` 已完成即可）
- **Phase 5（US3）**：依賴 Phase 2
- **Phase 6（US4）**：依賴 Phase 3（`public/teacher/console.html`）+ Phase 5（Socket.IO 學生連線）
- **Phase 7（Polish）**：依賴 Phase 3–6 全數完成

### US 間相依

- **US1**（教師登入）：無跨 US 相依
- **US2**（存取控制）：T016 驗證 T010，T010 在 Foundational 階段完成，US2 可在 US1 後立即進行
- **US3**（學生登入）：無跨 US 相依
- **US4**（重新連線/登出）：依賴 US1（console.html 骨架）+ US3（Socket.IO 學生 Session）

### Phase 2 內部平行

T006、T007、T008 操作不同檔案，可平行執行；T009 依賴 T007（sessionManager）；T010 依賴 T009。

---

## 平行執行範例

### Phase 2（Foundational）

```
同時啟動：
  T006 src/store/students.js
  T007 src/services/sessionManager.js
  T008 src/services/inputValidator.js
↓ 完成後
  T009 src/server.js
↓ 完成後
  T010 src/middleware/accessControl.js
```

### Phase 5（US3）

```
同時啟動：
  T017 test/inputValidation.test.js
  T018 test/studentAuth.test.js
  T021 public/student/login.html
  T022 public/student/waiting.html
↓ 完成後
  T019 src/services/studentAuth.js
↓ 完成後
  T020 src/routes/student.js
```

---

## 實作策略

### MVP 優先（US1 + US2）

1. 完成 Phase 1（Setup）
2. 完成 Phase 2（Foundational）
3. 完成 Phase 3（US1）→ 教師可登入控制台
4. 完成 Phase 4（US2）→ 存取控制保護生效
5. **停下來驗證**：執行 quickstart.md 情境 1–4

### 漸進交付

1. Setup + Foundational → 基礎建設就緒
2. US1 + US2 → 教師端 MVP，可展示
3. US3 → 學生端登入，可展示完整登入流程
4. US4 → 多裝置踢除、登出、離線偵測，完整功能
5. Polish → 整合驗證，準備後續子功能

---

## 備注

- `[P]` 任務操作不同檔案，無未完成的相依任務，可平行執行
- `[Story]` 標籤對應 spec.md 使用者故事，便於追蹤
- 每個使用者故事均可獨立完成與測試
- 每完成一個 Checkpoint 即可提交一個 commit
- 規格、資料模型細節請參閱 spec.md、data-model.md、contracts/
