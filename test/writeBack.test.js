process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

// 整合測試用：在 server 載入前替換 sheetsService，避免呼叫 Google API
const sheetsServicePath = require.resolve('../src/services/sheetsService');

let _fakeSheetsWriteClientInstance = null;

require.cache[sheetsServicePath] = {
  id: sheetsServicePath, filename: sheetsServicePath, loaded: true,
  exports: {
    createDriveClient: () => ({}),
    createSheetsClient: () => ({}),
    createSheetsWriteClient: () => _fakeSheetsWriteClientInstance,
    listWorksheets: async () => [],
    withRetry: async (fn) => fn(),
  },
};

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { toCellNotation, buildPayload, execute } = require('../src/services/writeBackService');
const questionsStore = require('../src/store/questions');
const rankingStore = require('../src/store/ranking');
const answersStore = require('../src/store/answers');
const activityPhase = require('../src/store/activityPhase');
const writeBackQueue = require('../src/store/writeBackQueue');
const { httpServer } = require('../src/server');

let port;
let teacherCookie;

function request(opts, body) {
  return new Promise((resolve, reject) => {
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = null; }
        resolve({ status: res.statusCode, data: parsed, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function loginTeacher() {
  const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
  const { headers } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/login', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
  }, payload);
  return (headers['set-cookie'] || [])[0] || '';
}

function postWriteBack() {
  return request({
    hostname: 'localhost', port,
    path: '/api/teacher/write-back', method: 'POST',
    headers: { Cookie: teacherCookie },
  });
}

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      port = httpServer.address().port;
      resolve();
    });
  });
  teacherCookie = await loginTeacher();
});

after(() => {
  httpServer.close();
});

beforeEach(() => {
  questionsStore.clear();
  answersStore.clear();
  rankingStore.clear();
  activityPhase.reset();
  writeBackQueue.reset();
  _fakeSheetsWriteClientInstance = null;
});

// ─── toCellNotation 單元測試 ──────────────────────────────────────────────────

describe('toCellNotation', () => {
  test('(0,0) = A1', () => assert.equal(toCellNotation(0, 0), 'A1'));
  test('(0,25) = Z1', () => assert.equal(toCellNotation(0, 25), 'Z1'));
  test('(0,26) = AA1', () => assert.equal(toCellNotation(0, 26), 'AA1'));
  test('(5,3) = D6', () => assert.equal(toCellNotation(5, 3), 'D6'));
});

// ─── buildPayload 單元測試 ────────────────────────────────────────────────────

describe('buildPayload', () => {
  test('單題：一筆 CellWriteEntry，range 正確', () => {
    questionsStore.setWorksheet('fake-sheet-id', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 2, columnIndex: 3 }] },
    ]);
    answersStore.save({
      questionNumber: '1', studentId: 'stu1', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: '答案A' }] },
    });
    rankingStore.finalizeRanking('1');
    const { entries, writtenCount } = buildPayload(['1']);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].range, 'D3');
    assert.deepEqual(entries[0].values, [['【stu1】：答案A']]);
    assert.equal(writtenCount, 1);
  });

  test('題組：依 subLabel 配對兩筆 CellWriteEntry', () => {
    questionsStore.setWorksheet('fake-sheet-id', [{
      questionNumber: '2',
      answerCells: [
        { subLabel: '(1)', rowIndex: 0, columnIndex: 1 },
        { subLabel: '(2)', rowIndex: 1, columnIndex: 1 },
      ],
    }]);
    answersStore.save({
      questionNumber: '2', studentId: 'stu1', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '(1)', text: '甲' }, { subLabel: '(2)', text: '乙' }] },
    });
    rankingStore.finalizeRanking('2');
    const { entries, writtenCount } = buildPayload(['2']);
    assert.equal(entries.length, 2);
    assert.equal(writtenCount, 1);
    const ranges = entries.map(e => e.range);
    assert.ok(ranges.includes('B1'));
    assert.ok(ranges.includes('B2'));
  });

  test('無第一名的題目不產生資料，writtenCount 不計入', () => {
    questionsStore.setWorksheet('fake-sheet-id', [
      { questionNumber: '3', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    // 不 finalizeRanking，故 getFinalFirst('3') = null
    const { entries, writtenCount } = buildPayload(['3']);
    assert.equal(entries.length, 0);
    assert.equal(writtenCount, 0);
  });

  test('有 group 時，第一格寫入「【學號_組別】：答案」格式', () => {
    questionsStore.setWorksheet('fake-sheet-id', [
      { questionNumber: '4', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    answersStore.save({
      questionNumber: '4', studentId: '112403001', group: '3', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: 'TCP' }] },
    });
    rankingStore.finalizeRanking('4');
    const { entries } = buildPayload(['4']);
    assert.deepEqual(entries[0].values, [['【112403001_3】：TCP']]);
  });

  test('題組：第一個作答格有前綴，其他小題只寫答案文字', () => {
    questionsStore.setWorksheet('fake-sheet-id', [{
      questionNumber: '5',
      answerCells: [
        { subLabel: '(1)', rowIndex: 0, columnIndex: 1 },
        { subLabel: '(2)', rowIndex: 1, columnIndex: 1 },
      ],
    }]);
    answersStore.save({
      questionNumber: '5', studentId: 'stu2', group: '2', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '(1)', text: '答案甲' }, { subLabel: '(2)', text: '答案乙' }] },
    });
    rankingStore.finalizeRanking('5');
    const { entries } = buildPayload(['5']);
    const e1 = entries.find(e => e.range === 'B1');
    const e2 = entries.find(e => e.range === 'B2');
    assert.deepEqual(e1.values, [['【stu2_2】：答案甲']]);
    assert.deepEqual(e2.values, [['答案乙']]);
  });

  test('組別為空時，格式為「【學號】：答案」', () => {
    questionsStore.setWorksheet('fake-sheet-id', [
      { questionNumber: '6', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    answersStore.save({
      questionNumber: '6', studentId: 'stu3', group: '', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: '答案' }] },
    });
    rankingStore.finalizeRanking('6');
    const { entries } = buildPayload(['6']);
    assert.deepEqual(entries[0].values, [['【stu3】：答案']]);
  });
});

// ─── execute 單元測試 ─────────────────────────────────────────────────────────

describe('execute', () => {
  test('以假 client 呼叫 batchUpdate，valueInputOption=RAW，data 正確', async () => {
    let called = false;
    let capturedArgs;
    const fakeClient = {
      spreadsheets: {
        values: {
          batchUpdate: async (args) => { called = true; capturedArgs = args; return {}; },
        },
      },
    };
    const entries = [{ range: 'A1', values: [['答案']] }];
    await execute('fake-id', entries, fakeClient);
    assert.ok(called);
    assert.equal(capturedArgs.spreadsheetId, 'fake-id');
    assert.equal(capturedArgs.requestBody.valueInputOption, 'RAW');
    assert.deepEqual(capturedArgs.requestBody.data, [{ range: 'A1', values: [['答案']] }]);
  });

  test('entries 為空時不呼叫 batchUpdate', async () => {
    let called = false;
    const fakeClient = {
      spreadsheets: { values: { batchUpdate: async () => { called = true; } } },
    };
    await execute('fake-id', [], fakeClient);
    assert.ok(!called);
  });
});

// ─── POST /api/teacher/write-back 整合測試（T009）────────────────────────────

describe('POST /api/teacher/write-back', () => {
  test('未登入 → 403', async () => {
    const res = await request({
      hostname: 'localhost', port,
      path: '/api/teacher/write-back', method: 'POST',
    });
    assert.equal(res.status, 403);
  });

  test('學習單未匯入 → 400 "尚未匯入學習單"', async () => {
    const res = await postWriteBack();
    assert.equal(res.status, 400);
    assert.equal(res.data.error, '尚未匯入學習單');
  });

  test('已公布題目全部無第一名 → 200 writtenCount:0 且不呼叫 Google', async () => {
    let batchUpdateCalled = false;
    _fakeSheetsWriteClientInstance = {
      spreadsheets: {
        values: {
          batchUpdate: async () => { batchUpdateCalled = true; return {}; },
        },
      },
    };
    questionsStore.setWorksheet('sheet-1', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    activityPhase.markPublished(['1']);
    // 不 finalizeRanking，無第一名
    const res = await postWriteBack();
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.writtenCount, 0);
    assert.ok(!batchUpdateCalled, 'batchUpdate 不應被呼叫');
  });

  test('正常寫回 → 200 writtenCount 正確', async () => {
    let batchUpdateCalled = false;
    _fakeSheetsWriteClientInstance = {
      spreadsheets: {
        values: {
          batchUpdate: async () => { batchUpdateCalled = true; return {}; },
        },
      },
    };
    questionsStore.setWorksheet('sheet-1', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    answersStore.save({
      questionNumber: '1', studentId: 'stu1', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: '正確答案' }] },
    });
    rankingStore.finalizeRanking('1');
    activityPhase.markPublished(['1']);
    const res = await postWriteBack();
    assert.equal(res.status, 200);
    assert.equal(res.data.ok, true);
    assert.equal(res.data.writtenCount, 1);
    assert.ok(batchUpdateCalled, 'batchUpdate 應被呼叫');
  });
});

// ─── T010：有匯入的學習單，但無已公布題目 ────────────────────────────────────

describe('POST /api/teacher/write-back 無已公布題目', () => {
  test('已匯入學習單但無已公布題目 → 400 "沒有可寫回的題目"', async () => {
    questionsStore.setWorksheet('sheet-1', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    // 不 markPublished，getPublished() = []
    const res = await postWriteBack();
    assert.equal(res.status, 400);
    assert.equal(res.data.error, '沒有可寫回的題目');
  });
});

// ─── T012：Google 錯誤映射（全部回 502）────────────────────────────────────

function setupWriteData(fakeBatchUpdate) {
  questionsStore.setWorksheet('sheet-err', [
    { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
  ]);
  answersStore.save({
    questionNumber: '1', studentId: 'stu1', isDuplicate: false,
    adjudicatedAt: 1, serialNumber: 1,
    content: { entries: [{ subLabel: '', text: '答案' }] },
  });
  rankingStore.finalizeRanking('1');
  activityPhase.markPublished(['1']);
  _fakeSheetsWriteClientInstance = {
    spreadsheets: { values: { batchUpdate: fakeBatchUpdate } },
  };
}

describe('POST /api/teacher/write-back Google 錯誤映射', () => {
  test('Google 403 → 502 "沒有編輯權限"', async () => {
    setupWriteData(async () => { const e = new Error('forbidden'); e.status = 403; throw e; });
    const res = await postWriteBack();
    assert.equal(res.status, 502);
    assert.equal(res.data.error, '沒有編輯權限');
  });

  test('Google 404 → 502 "找不到學習單"', async () => {
    setupWriteData(async () => { const e = new Error('not found'); e.status = 404; throw e; });
    const res = await postWriteBack();
    assert.equal(res.status, 502);
    assert.equal(res.data.error, '找不到學習單');
  });

  test('Google 429 → 502 "寫入請求過於頻繁，請稍後再試"', async () => {
    setupWriteData(async () => { const e = new Error('too many'); e.status = 429; throw e; });
    const res = await postWriteBack();
    assert.equal(res.status, 502);
    assert.equal(res.data.error, '寫入請求過於頻繁，請稍後再試');
  });

  test('其他 4xx → 502 "寫入失敗，請稍後再試"', async () => {
    setupWriteData(async () => { const e = new Error('bad request'); e.status = 400; throw e; });
    const res = await postWriteBack();
    assert.equal(res.status, 502);
    assert.equal(res.data.error, '寫入失敗，請稍後再試');
  });

  test('無狀態碼（重試用完）→ 502 "無法連線至雲端服務，請稍後再試"', async () => {
    setupWriteData(async () => { throw new Error('無法連線至雲端服務，請稍後再試'); });
    const res = await postWriteBack();
    assert.equal(res.status, 502);
    assert.equal(res.data.error, '無法連線至雲端服務，請稍後再試');
  });
});

// ─── T013：WriteBackQueue 單元測試 ────────────────────────────────────────

describe('WriteBackQueue', () => {
  test('單一 task 立即執行並回傳結果', async () => {
    const result = await writeBackQueue.enqueue(() => Promise.resolve('done'));
    assert.equal(result, 'done');
  });

  test('第二個 task 等待第一個完成後才執行', async () => {
    const log = [];
    let resolveFirst;
    const p1 = writeBackQueue.enqueue(() => new Promise(res => {
      resolveFirst = () => { log.push('1'); res(); };
    }));
    const p2 = writeBackQueue.enqueue(() => { log.push('2'); return Promise.resolve(); });
    // 等待 microtask 讓 task1 開始執行（resolveFirst 被賦值）
    await new Promise(resolve => setImmediate(resolve));
    resolveFirst();
    await Promise.all([p1, p2]);
    assert.deepEqual(log, ['1', '2']);
  });

  test('第一個 task 失敗不阻塞第二個', async () => {
    let ran = false;
    const p1 = writeBackQueue.enqueue(() => Promise.reject(new Error('fail')));
    const p2 = writeBackQueue.enqueue(() => { ran = true; return Promise.resolve(); });
    await p1.catch(() => {});
    await p2;
    assert.ok(ran);
  });

  test('isWriting() 在執行中為 true，完成後為 false', async () => {
    let during = false;
    const p = writeBackQueue.enqueue(async () => {
      during = writeBackQueue.isWriting();
    });
    await p;
    assert.ok(during);
    assert.ok(!writeBackQueue.isWriting());
  });

  test('reset() 後 isWriting() 為 false', () => {
    writeBackQueue.reset();
    assert.ok(!writeBackQueue.isWriting());
  });
});

// ─── T014：兩個同時 POST 請求依序完成，都回 200 ──────────────────────────

describe('POST /api/teacher/write-back 佇列並行', () => {
  test('兩個同時 POST 請求都回 200（依序，不回 409）', async () => {
    questionsStore.setWorksheet('sheet-1', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    answersStore.save({
      questionNumber: '1', studentId: 'stu1', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: '答案' }] },
    });
    rankingStore.finalizeRanking('1');
    activityPhase.markPublished(['1']);
    _fakeSheetsWriteClientInstance = {
      spreadsheets: { values: { batchUpdate: async () => ({}) } },
    };
    const [r1, r2] = await Promise.all([postWriteBack(), postWriteBack()]);
    assert.equal(r1.status, 200);
    assert.equal(r2.status, 200);
  });
});

// ─── T020：先匯入 ws1 再匯入 ws2，POST write-back 使用 ws2 ──────────────

describe('POST /api/teacher/write-back 使用最新 spreadsheetId', () => {
  test('先匯入 ws1 再匯入 ws2，確認寫回的是 ws2', async () => {
    const capturedIds = [];
    _fakeSheetsWriteClientInstance = {
      spreadsheets: {
        values: {
          batchUpdate: async (args) => { capturedIds.push(args.spreadsheetId); return {}; },
        },
      },
    };
    questionsStore.setWorksheet('ws1', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    questionsStore.setWorksheet('ws2', [
      { questionNumber: '1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
    ]);
    answersStore.save({
      questionNumber: '1', studentId: 'stu1', isDuplicate: false,
      adjudicatedAt: 1, serialNumber: 1,
      content: { entries: [{ subLabel: '', text: '答案' }] },
    });
    rankingStore.finalizeRanking('1');
    activityPhase.markPublished(['1']);
    const res = await postWriteBack();
    assert.equal(res.status, 200);
    assert.equal(capturedIds[0], 'ws2');
  });
});
