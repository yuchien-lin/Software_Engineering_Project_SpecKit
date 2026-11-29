process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');

// 清除快取的模組清單，確保每次取得全新實例
const MODULES_TO_CLEAR = [
  '../src/store/serial',
  '../src/store/answers',
  '../src/store/questions',
  '../src/store/students',
  '../src/store/sockets',
  '../src/store/submitQueue',
  '../src/store/ranking',
  '../src/services/answerValidator',
  '../src/services/inputValidator',
  '../src/services/studentAuth',
  '../src/services/sessionManager',
  '../src/middleware/accessControl',
  '../src/routes/student',
  '../src/routes/teacher',
  '../src/routes/questions',
  '../src/server',
];

describe('stress: 100 位學生透過 HTTP 路由同時送出（SC-002，FR-026）', () => {
  let httpServer, questionsStore, answersStore, submitQueueModule, rankingModule;
  let baseUrl;
  const STUDENTS = 100;
  const cookies = new Array(STUDENTS); // [{ studentId, cookie }]

  before(async () => {
    // 清除模組快取，確保 serial counter 從 0 重置
    MODULES_TO_CLEAR.forEach((m) => {
      try { delete require.cache[require.resolve(m)]; } catch (_) {}
    });

    const serverModule = require('../src/server');
    httpServer = serverModule.httpServer;

    // 取得與伺服器共用的 store 實例
    questionsStore = require('../src/store/questions');
    answersStore = require('../src/store/answers');
    submitQueueModule = require('../src/store/submitQueue');
    rankingModule = require('../src/store/ranking');

    // 啟動伺服器（port 0 = 隨機埠）
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;

    // 在程式內匯入一題並開放（不經 HTTP，直接操作 store）
    questionsStore.setWorksheet('stress-test', [
      { questionNumber: 'Q1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    questionsStore.updateStatus('Q1', 'OPEN');

    // 100 位學生並行登入，各取得 Session Cookie
    await Promise.all(
      Array.from({ length: STUDENTS }, async (_, i) => {
        const studentId = `S${String(i + 1).padStart(3, '0')}`;
        const group = (i % 10) + 1;
        const res = await fetch(`${baseUrl}/api/student/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ studentId, group }),
        });
        assert.ok(res.ok, `${studentId} 登入 HTTP 狀態非 2xx`);
        const setCookie = res.headers.get('set-cookie');
        assert.ok(setCookie, `${studentId} 登入失敗：無 set-cookie`);
        cookies[i] = { studentId, cookie: setCookie.split(';')[0] };
      })
    );
  });

  after(async () => {
    if (httpServer && httpServer.listening) {
      // 關閉所有 keep-alive 連線（Node 18.2+），再關閉伺服器
      if (typeof httpServer.closeAllConnections === 'function') {
        httpServer.closeAllConnections();
      }
      await new Promise((resolve) => httpServer.close(resolve));
    }
  });

  it('100 筆全部 RECEIVED、3 秒內完成、流水號 1–100 無遺漏無重複依遞增排列', async () => {
    const text = '一'.repeat(290); // ~290 Unicode code points

    const start = Date.now();

    // 以 Promise.all 讓 100 位學生同時呼叫 POST /api/student/answers
    const results = await Promise.all(
      cookies.map(({ studentId, cookie }) =>
        fetch(`${baseUrl}/api/student/answers`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({ questionNumber: 'Q1', content: { entries: [{ text }] } }),
        }).then((r) => r.json())
      )
    );

    const elapsed = Date.now() - start;

    // 100 筆全部回覆 RECEIVED
    for (let i = 0; i < STUDENTS; i++) {
      assert.equal(results[i].ok, true, `${cookies[i].studentId} 未回 ok:true（result=${results[i].result}）`);
      assert.equal(results[i].result, 'RECEIVED', `${cookies[i].studentId} 未回 RECEIVED`);
    }

    // 從第一筆送出到全部收到回覆在 3 秒內
    assert.ok(elapsed < 3000, `耗時 ${elapsed} ms，超過 3 秒`);

    // 關題、清空佇列、確定最終第一名
    questionsStore.updateStatus('Q1', 'FINISHED');
    submitQueueModule.processAll();
    rankingModule.finalizeRanking('Q1');

    // 流水號 1–100 無遺漏、無重複、依遞增排列（排序後驗證集合完整性）
    const all = answersStore.getAllByQuestion('Q1', {});
    assert.equal(all.length, STUDENTS, `答案筆數應為 ${STUDENTS}，實際為 ${all.length}`);

    const serialNumbers = all.map((a) => a.serialNumber).sort((x, y) => x - y);

    const unique = new Set(serialNumbers);
    assert.equal(unique.size, STUDENTS, '流水號有重複');

    for (let i = 1; i <= STUDENTS; i++) {
      assert.ok(unique.has(i), `流水號 ${i} 遺漏`);
    }

    for (let i = 0; i < STUDENTS; i++) {
      assert.equal(serialNumbers[i], i + 1, `排序第 ${i} 位流水號應為 ${i + 1}，實際為 ${serialNumbers[i]}`);
    }

    // (1) getAllByQuestion 不排序直接取出，流水號已依 1→100 遞增
    // （Node.js 單執行緒：插入順序 = 事件迴圈處理順序 = 流水號遞增順序）
    for (let i = 0; i < STUDENTS; i++) {
      assert.equal(
        all[i].serialNumber,
        i + 1,
        `插入順序第 ${i} 位流水號應為 ${i + 1}，實際為 ${all[i].serialNumber}`
      );
    }

    // (2) getRanking 依 adjudicatedAt 排序，結果與流水號遞增順序一致
    const ranking = answersStore.getRanking('Q1');
    assert.equal(ranking.length, STUDENTS, `getRanking 長度應為 ${STUDENTS}`);
    for (let i = 0; i < STUDENTS; i++) {
      assert.equal(
        ranking[i].serialNumber,
        i + 1,
        `排名第 ${i + 1} 位流水號應為 ${i + 1}，實際為 ${ranking[i].serialNumber}`
      );
    }

    // getFinalFirst 的 serialNumber 應為 1（最先送達）
    const finalFirst = rankingModule.getFinalFirst('Q1');
    assert.ok(finalFirst, 'getFinalFirst 應回傳非 null');
    assert.equal(finalFirst.serialNumber, 1, `getFinalFirst serialNumber 應為 1，實際為 ${finalFirst.serialNumber}`);
  });
});
