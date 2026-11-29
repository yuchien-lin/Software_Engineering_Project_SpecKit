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
    assert.deepEqual(entries[0].values, [['答案A']]);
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
