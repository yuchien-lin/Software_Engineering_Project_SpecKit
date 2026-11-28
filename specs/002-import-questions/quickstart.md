# Quickstart & Validation Guide: 匯入題目與題目開關

**Branch**: `002-question-import` | **Date**: 2026-11-28
**Ref**: [contracts/http-routes.md](contracts/http-routes.md) | [data-model.md](data-model.md)

---

## 前置條件

1. Node.js ≥ 18 已安裝。
2. 專案根目錄有 `.env`，包含：
   ```
   TEACHER_ACCOUNT=<教師帳號>
   TEACHER_PASSWORD=<教師密碼>
   SESSION_SECRET=<任意字串>
   GOOGLE_SERVICE_ACCOUNT_KEY_PATH=./credentials/service-account.json
   GOOGLE_DRIVE_FOLDER_ID=<含有學習單的資料夾 ID>
   ```
3. 服務帳戶 JSON 金鑰檔置於 `credentials/service-account.json`（此路徑已加入 `.gitignore`）。
4. 該服務帳戶已被加入 Google Drive 資料夾的「編輯者」共用對象，且已被加入欲測試的 Google Sheets 試算表的「Viewer」共用對象。
5. 安裝依賴：
   ```
   npm install
   ```
6. 執行安全稽核（確認無高風險漏洞）：
   ```
   npm audit
   ```

---

## 啟動伺服器

```
npm start
```

成功輸出：`伺服器已啟動：http://localhost:3000`

---

## 自動化測試

```
npm test
```

預期輸出範例：
```
▶ worksheetParser
  ✔ 表頭不在第一列時仍能正確找到題號欄 (Xms)
  ✔ 單題學習單解析（作答格數量為 1） (Xms)
  ✔ 單題作答格欄索引正確（answerStartCol） (Xms)
  ✔ 題組學習單解析（作答格數量等於小題數） (Xms)
  ✔ 題組作答格欄索引正確（answerStartCol + 1） (Xms)
  ✔ 題組小題標記不被算成作答格 (Xms)
  ✔ 全形括號小題標記（1）被正確識別為題組小題 (Xms)
  ✔ 前後有空白的標記「 (1) 」被正確識別並去除空白 (Xms)
  ✔ 題目間的空白分隔列不產生作答格 (Xms)
  ✔ 表格外的空白列不產生多餘題目 (Xms)
  ✔ 合併儲存格展開（題號跨多列） (Xms)
  ✔ 合併儲存格展開（作答表頭跨兩欄） (Xms)
  ✔ 找不到題號欄時拋出錯誤 (Xms)
  ✔ 找不到作答欄時拋出錯誤 (Xms)
  ✔ 學習單無任何題目時拋出錯誤 (Xms)
▶ sheetsService
  ✔ 列出資料夾中的學習單（模擬回應） (Xms)
  ✔ 資料夾無學習單時拋出錯誤 (Xms)
  ✔ 連線失敗後自動重試 2 次（每次間隔 2 秒） (Xms)
  ✔ 重試 2 次仍失敗時拋出錯誤 (Xms)
▶ questionsStore
  ✔ 匯入後狀態預設為 CLOSED (Xms)
  ✔ CLOSED → OPEN 轉換合法 (Xms)
  ✔ OPEN → FINISHED 轉換合法 (Xms)
  ✔ FINISHED → OPEN 轉換拋出錯誤 (Xms)
  ✔ 有題目開放中時重新匯入拋出錯誤 (Xms)
▶ accessControl（教師路由保護）
  ✔ 未登入者呼叫 /api/teacher/worksheets 被拒絕 (Xms)
  ✔ 學生身分呼叫 /api/teacher/import 被拒絕 (Xms)
```

---

## 手動驗證流程

### 場景 A：從資料夾清單匯入

1. 開啟瀏覽器，前往 `http://localhost:3000/teacher/login`，以教師帳號登入。
2. 前往 `http://localhost:3000/teacher/console`，確認頁面顯示題目管理區塊。
3. 確認頁面顯示下拉選單，其中列出資料夾內的學習單名稱；選擇其中一份學習單後點選「匯入」按鈕。
4. 確認匯入後：
   - 題目列表顯示，每題顯示題號。
   - 每題狀態均為「尚未開放」。
   - 題組（如「第 2 題」有 (1)(2) 兩個小題）仍顯示為一題。

**預期結果**: 題目列表出現，狀態全為「尚未開放」。

---

### 場景 B：貼上連結匯入

1. 在題目管理區塊找到連結輸入欄，貼上有效的 Google Sheets URL。
2. 點選「匯入」，確認題目列表正確呈現。

**預期結果**: 與場景 A 相同。

---

### 場景 C：開啟與結束題目

1. 完成場景 A 後，點選第一題的「開始」按鈕。
2. 確認第一題狀態變為「開放中」，其他題仍為「尚未開放」。
3. 點選第一題的「停止」按鈕。
4. 確認第一題狀態變為「已結束」，「開始」按鈕變為不可用（灰色或隱藏）。
5. 嘗試點選已結束題目的「開始」按鈕（若仍可點擊），確認頁面顯示錯誤提示「此題已結束，無法重新開放」。

**預期結果**: 狀態轉換正確，已結束題目無法重新開放。

---

### 場景 D：有題目開放中時禁止重新匯入

1. 完成場景 A 後，開放任一題目（狀態變為「開放中」）。
2. 嘗試重新匯入（點選另一份學習單或貼上新連結）。
3. 確認頁面顯示錯誤訊息「有題目正在開放中，請先停止所有開放中的題目後再重新匯入」。

**預期結果**: 匯入被拒絕，錯誤訊息清楚。

---

### 場景 E：錯誤情境

| 情境 | 操作 | 預期錯誤訊息 |
|------|------|--------------|
| 貼上無效連結 | 貼上 `https://google.com` | 「連結格式有誤，請貼上有效的 Google Sheets 連結」 |
| 無讀取權限試算表 | 匯入服務帳戶未取得權限的試算表 | 「無法讀取學習單，請確認服務帳戶已取得試算表存取權限」 |
| 資料夾 ID 錯誤（將 `GOOGLE_DRIVE_FOLDER_ID` 改成不存在的 ID 後重啟） | 開啟下拉選單（頁面載入時自動呼叫） | 「無法讀取雲端資料夾，請確認資料夾 ID 正確且服務帳戶已取得存取權限」 |
| 學習單無題號欄 | 匯入不含「題號」欄的試算表 | 「找不到題號欄，請確認學習單格式正確」 |

---

## 測試中使用的假資料格式

測試檔中使用以下假 Google API 回應，**不連線真實 Google 服務**。

假資料結構反映實際學習單版型：前幾列為空白列與標題列，表頭列在後方；「作答」表頭為跨兩欄合併；題組題號跨多列合併；題目間有空白分隔列。

```js
// Sheets.spreadsheets.values.get 假回應（已將合併格左上角值填入展開前）
// 欄索引：0=題號, 1=題目, 2=作答(標記/左), 3=作答(右)
// 注意：Google 省略列尾空白格，結尾空白列也可能不回傳；
//       解析時須以 row[col] ?? "" 存取所有格，不可假設列長度一致。
const fakeValues = {
  data: {
    values: [
      [],                                      // row 0：空白列（整列省略，回傳空陣列）
      ['第一單元'],                            // row 1：標題列（結尾空白格省略，只有欄 0）
      [],                                      // row 2：空白列
      ['題號', '題目', '作答', '作答'],         // row 3：表頭列（作答跨兩欄合併展開後）
      ['1', '單題題目'],                       // row 4：單題（作答格在欄 2 為空白，列尾省略）
      [],                                      // row 5：空白分隔列
      ['2', '題組題目', '(1)'],                // row 6：題組第一小題（作答格在欄 3 為空白，省略）
      ['2', '題組題目', '(2)'],                // row 7：題組第二小題
                                               // row 8：結尾空白列，整列不回傳
    ]
  }
};

// Sheets.spreadsheets.get 假回應（merges）
// 合併項目：標題列跨欄、作答表頭跨欄、題組題號跨列、單題作答格跨欄
const fakeMerges = {
  data: {
    sheets: [{
      merges: [
        // row 1 標題列跨全欄
        { startRowIndex: 1, endRowIndex: 2, startColumnIndex: 0, endColumnIndex: 4 },
        // row 3 「作答」表頭跨兩欄（欄 2–3）
        { startRowIndex: 3, endRowIndex: 4, startColumnIndex: 2, endColumnIndex: 4 },
        // row 4 單題作答格跨兩欄（欄 2–3）
        { startRowIndex: 4, endRowIndex: 5, startColumnIndex: 2, endColumnIndex: 4 },
        // row 6–7 題組題號欄跨兩列（欄 0）
        { startRowIndex: 6, endRowIndex: 8, startColumnIndex: 0, endColumnIndex: 1 },
        // row 6–7 題組題目欄跨兩列（欄 1）
        { startRowIndex: 6, endRowIndex: 8, startColumnIndex: 1, endColumnIndex: 2 },
      ]
    }]
  }
};

// Drive.files.list 假回應
const fakeFileList = {
  data: {
    files: [
      { id: 'sheet001', name: '第一單元學習單' },
      { id: 'sheet002', name: '第二單元學習單' },
    ]
  }
};
```

以上假資料展開合併後，解析結果預期：
- 題目共 2 題
- 第 1 題（單題）：1 個 `AnswerCell`，`rowIndex=4, columnIndex=2, subLabel=""`
- 第 2 題（題組）：2 個 `AnswerCell`
  - `rowIndex=6, columnIndex=3, subLabel="(1)"`
  - `rowIndex=7, columnIndex=3, subLabel="(2)"`

詳細假資料與注入方式見 `test/worksheetParser.test.js`、`test/sheetsService.test.js`。
