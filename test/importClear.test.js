process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

// 在 server 載入前替換兩個外部依賴，避免呼叫 Google API
const sheetsServicePath = require.resolve('../src/services/sheetsService');
const worksheetParserPath = require.resolve('../src/services/worksheetParser');

const FAKE_QUESTIONS = [{ questionNumber: '1', answerCells: [{ subLabel: '' }] }];

require.cache[sheetsServicePath] = {
  id: sheetsServicePath, filename: sheetsServicePath, loaded: true,
  exports: {
    createDriveClient: () => ({}),
    createSheetsClient: () => ({}),
    listWorksheets: async () => [],
  },
};
require.cache[worksheetParserPath] = {
  id: worksheetParserPath, filename: worksheetParserPath, loaded: true,
  exports: { parseWorksheet: async () => FAKE_QUESTIONS },
};

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { httpServer } = require('../src/server');
const questionsStore = require('../src/store/questions');
const answersStore = require('../src/store/answers');
const submitQueue = require('../src/store/submitQueue');
const rankingModule = require('../src/store/ranking');
const activityPhase = require('../src/store/activityPhase');
const serial = require('../src/store/serial');
const studentsStore = require('../src/store/students');
const answersBatchService = require('../src/services/answersBatchService');

let port;
let teacherCookie;
let studentCookie;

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

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      port = httpServer.address().port;
      resolve();
    });
  });
  teacherCookie = await loginTeacher();
});

after(async () => {
  await new Promise((resolve, reject) => {
    httpServer.close(err => err ? reject(err) : resolve());
  });
});

beforeEach(async () => {
  questionsStore.clear();
  answersStore.clear();
  submitQueue.reset();
  rankingModule.clear();
  activityPhase.reset();
  serial.reset();
  studentsStore.clear();
  answersBatchService.stopAll();

  const payload = JSON.stringify({ studentId: 'S001', group: 1 });
  const { headers } = await request({
    hostname: 'localhost', port,
    path: '/api/student/login', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
  }, payload);
  studentCookie = (headers['set-cookie'] || [])[0] || '';
});

// ── ActivityPhase 新方法單元測試 ──────────────────────────

describe('activityPhase 新方法', () => {
  test('clearPublished() 清除已公布題號', () => {
    activityPhase.markPublished(['1', '2']);
    assert.strictEqual(activityPhase.getPublished().length, 2);
    activityPhase.clearPublished();
    assert.strictEqual(activityPhase.getPublished().length, 0);
  });

  test('nextRound() 遞增 round', () => {
    assert.strictEqual(activityPhase.getRound(), 0);
    activityPhase.nextRound();
    assert.strictEqual(activityPhase.getRound(), 1);
    activityPhase.nextRound();
    assert.strictEqual(activityPhase.getRound(), 2);
  });

  test('reset() 將 round 歸零', () => {
    activityPhase.nextRound();
    activityPhase.nextRound();
    activityPhase.reset();
    assert.strictEqual(activityPhase.getRound(), 0);
  });

  test('clearPublished() 不影響 round', () => {
    activityPhase.nextRound();
    activityPhase.markPublished(['1']);
    activityPhase.clearPublished();
    assert.strictEqual(activityPhase.getRound(), 1);
  });
});

// ── POST /api/teacher/import 清除行為整合測試 ────────────

test('POST /api/teacher/import：answersStore 清空、已公布結果清空、serial 重置、round 遞增、studentStatus 回到 NOT_ANSWERED、回應含 round', async () => {
  // 預先建立題目（不開放，import 路由要求無開放中題目）並直接寫入回答
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [{ subLabel: '' }] }]);
  const sn = serial.next();
  const hr = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S001', group: 1,
    content: { entries: [{ subLabel: '', text: '答案' }] },
    receivedAt: Date.now(), receivedAtHr: hr, serialNumber: sn,
    adjudicatedAt: hr, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });
  activityPhase.markPublished(['1']);
  const roundBefore = activityPhase.getRound();

  // 呼叫匯入 API（parseWorksheet 已被 mock，回傳 FAKE_QUESTIONS）
  const importPayload = JSON.stringify({ spreadsheetId: 'fake-sheet-id' });
  const { status, data: importData } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/import', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(importPayload), Cookie: teacherCookie },
  }, importPayload);

  assert.strictEqual(status, 200, '匯入應成功（200）');
  assert.ok(importData.ok, '匯入回應 ok 應為 true');
  assert.strictEqual(typeof importData.round, 'number', '回應應含 round');
  assert.ok(importData.round > roundBefore, `回應 round(${importData.round}) 應大於匯入前(${roundBefore})`);

  // answersStore 應清空
  const remaining = answersStore.getAllByQuestion('1', {});
  assert.strictEqual(remaining.length, 0, '匯入後 answersStore 應清空');

  // 已公布結果應清空
  assert.strictEqual(activityPhase.getPublished().length, 0, '匯入後已公布結果應清空');

  // serial 重置：下一筆流水號應為 1
  assert.strictEqual(serial.next(), 1, '匯入後 serial 應重置為 1');

  // 學生 studentStatus 應回到 NOT_ANSWERED
  const { data: qData } = await request({
    hostname: 'localhost', port,
    path: '/api/student/questions', method: 'GET',
    headers: { Cookie: studentCookie },
  });
  assert.ok(qData.ok);
  const q = qData.questions.find(x => x.questionNumber === '1');
  assert.ok(q, '應有題目 1');
  assert.strictEqual(q.studentStatus, 'NOT_ANSWERED', '匯入後學生狀態應回到 NOT_ANSWERED');
});

// ── GET /api/student/questions 包含 round 欄位 ──────────────

test('GET /api/student/questions 回應包含 round 欄位', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);

  const { data } = await request({
    hostname: 'localhost', port,
    path: '/api/student/questions', method: 'GET',
    headers: { Cookie: studentCookie },
  });
  assert.ok(data.ok);
  assert.strictEqual(typeof data.round, 'number', 'round 應為數字');
});
