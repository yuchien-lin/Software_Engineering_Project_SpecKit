process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

const { httpServer } = require('../src/server');
const questionsStore = require('../src/store/questions');
const answersStore = require('../src/store/answers');
const submitQueue = require('../src/store/submitQueue');
const rankingModule = require('../src/store/ranking');
const serial = require('../src/store/serial');
const answersBatchService = require('../src/services/answersBatchService');

let baseUrl;
let teacherCookie;

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      baseUrl = `http://localhost:${httpServer.address().port}`;
      resolve();
    });
  });

  const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
  teacherCookie = await new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path: '/api/teacher/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    };
    const req = http.request(opts, (res) => {
      res.resume();
      res.on('end', () => resolve((res.headers['set-cookie'] || [])[0] || ''));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
});

after(async () => {
  await new Promise((resolve, reject) => {
    httpServer.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  questionsStore.clear();
  answersStore.clear();
  submitQueue.reset();
  rankingModule.clear();
  serial.reset();
  answersBatchService.stopAll();
});

function getWithCookie(path, cookie) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path,
      method: 'GET',
      headers: cookie ? { Cookie: cookie } : {},
    };
    const req = http.request(opts, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body) }));
    });
    req.on('error', reject);
    req.end();
  });
}

function saveAnswer(qn, studentId, group, adjudicatedAt = null) {
  const sn = serial.next();
  const answer = {
    questionNumber: qn,
    studentId,
    group,
    content: { entries: [{ subLabel: '', text: '測試答案' }] },
    receivedAt: Date.now(),
    receivedAtHr: process.hrtime.bigint(),
    serialNumber: sn,
    adjudicatedAt,
    result: adjudicatedAt ? 'RECEIVED' : 'PENDING',
    invalidReason: null,
    isDuplicate: false,
  };
  answersStore.save(answer);
  return answer;
}

test('GET /api/teacher/questions/:qn/answers：題號不存在回 404', async () => {
  questionsStore.setWorksheet('ws1', []);
  const { status, data } = await getWithCookie('/api/teacher/questions/99/answers', teacherCookie);
  assert.strictEqual(status, 404);
  assert.strictEqual(data.ok, false);
});

test('GET /api/teacher/questions/:qn/answers：重複送出（isDuplicate=true）不出現在列表', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  // 正常答案
  const adj = 1735000000000000000n;
  saveAnswer('1', 'S001', 1, adj);
  // 重複答案
  const dup = {
    questionNumber: '1',
    studentId: 'S001',
    group: 1,
    content: { entries: [{ subLabel: '', text: '重複' }] },
    receivedAt: Date.now(),
    receivedAtHr: process.hrtime.bigint(),
    serialNumber: serial.next(),
    adjudicatedAt: adj + 1n,
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: true,
  };
  answersStore.save(dup);

  const { status, data } = await getWithCookie('/api/teacher/questions/1/answers', teacherCookie);
  assert.strictEqual(status, 200);
  assert.strictEqual(data.answers.length, 1);
  assert.strictEqual(data.answers[0].studentId, 'S001');
});

test('GET /api/teacher/questions/:qn/answers：沒有判定時間的回答不列出', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  saveAnswer('1', 'S001', 1, null); // 無判定時間

  const { data } = await getWithCookie('/api/teacher/questions/1/answers', teacherCookie);
  assert.strictEqual(data.answers.length, 0);
  assert.strictEqual(data.first, null);
});

test('GET /api/teacher/questions/:qn/answers：OPEN 時 firstConfirmed 為 false', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  saveAnswer('1', 'S001', 1, 1735000000000000000n);

  const { data } = await getWithCookie('/api/teacher/questions/1/answers', teacherCookie);
  assert.strictEqual(data.firstConfirmed, false);
});

test('GET /api/teacher/questions/:qn/answers：FINISHED 時 firstConfirmed 為 true 且 first 來自 getFinalFirst', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  const adj = 1735000000000000000n;
  saveAnswer('1', 'S001', 1, adj);
  rankingModule.finalizeRanking('1');
  questionsStore.updateStatus('1', 'FINISHED');

  const { data } = await getWithCookie('/api/teacher/questions/1/answers', teacherCookie);
  assert.strictEqual(data.firstConfirmed, true);
  assert.strictEqual(data.first.studentId, 'S001');
});
