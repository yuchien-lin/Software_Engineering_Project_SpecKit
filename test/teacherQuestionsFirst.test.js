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
const activityPhase = require('../src/store/activityPhase');
const serial = require('../src/store/serial');
const answersBatchService = require('../src/services/answersBatchService');
const rankingModule = require('../src/store/ranking');
const submitQueue = require('../src/store/submitQueue');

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
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      port = httpServer.address().port;
      resolve();
    });
  });
  const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
  const { headers } = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: 'localhost', port,
      path: '/api/teacher/login', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, (res) => {
      res.resume();
      res.on('end', () => resolve({ headers: res.headers }));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
  teacherCookie = (headers['set-cookie'] || [])[0] || '';
});

after(async () => {
  await new Promise((resolve, reject) => {
    httpServer.close(err => err ? reject(err) : resolve());
  });
});

beforeEach(() => {
  questionsStore.clear();
  answersStore.clear();
  submitQueue.reset();
  rankingModule.clear();
  activityPhase.reset();
  serial.reset();
  answersBatchService.stopAll();
});

test('GET /api/teacher/questions：無回答時每題 first 為 null、firstConfirmed 為 false', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ subLabel: '' }] },
  ]);
  const { status, data } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/questions', method: 'GET',
    headers: { Cookie: teacherCookie },
  });
  assert.strictEqual(status, 200);
  assert.ok(data.ok);
  assert.strictEqual(data.questions.length, 2);
  for (const q of data.questions) {
    assert.ok('first' in q, '每題應含 first 欄位');
    assert.ok('firstConfirmed' in q, '每題應含 firstConfirmed 欄位');
    assert.strictEqual(q.first, null, '無回答時 first 應為 null');
    assert.strictEqual(q.firstConfirmed, false);
  }
});

test('GET /api/teacher/questions：OPEN 題有回答時 first 不為 null，firstConfirmed 為 false（暫定）', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [{ subLabel: '' }] }]);
  questionsStore.updateStatus('1', 'OPEN');
  const sn = serial.next();
  const hr = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S001', group: 1,
    content: { entries: [{ subLabel: '', text: '答案' }] },
    receivedAt: Date.now(), receivedAtHr: hr, serialNumber: sn,
    adjudicatedAt: hr, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });
  const { data } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/questions', method: 'GET',
    headers: { Cookie: teacherCookie },
  });
  assert.ok(data.ok);
  const q1 = data.questions.find(q => q.questionNumber === '1');
  assert.ok(q1.first !== null, 'OPEN 題有回答時 first 不應為 null');
  assert.strictEqual(q1.first.studentId, 'S001');
  assert.strictEqual(q1.firstConfirmed, false, 'OPEN 題 firstConfirmed 應為 false');
});

test('GET /api/teacher/questions：FINISHED 題有回答時 firstConfirmed 為 true（確定）', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [{ subLabel: '' }] }]);
  questionsStore.updateStatus('1', 'OPEN');
  const sn = serial.next();
  const hr = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S001', group: 1,
    content: { entries: [{ subLabel: '', text: '答案' }] },
    receivedAt: Date.now(), receivedAtHr: hr, serialNumber: sn,
    adjudicatedAt: hr, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });
  questionsStore.updateStatus('1', 'FINISHED');
  rankingModule.finalizeRanking('1');
  const { data } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/questions', method: 'GET',
    headers: { Cookie: teacherCookie },
  });
  const q1 = data.questions.find(q => q.questionNumber === '1');
  assert.strictEqual(q1.firstConfirmed, true, 'FINISHED 題 firstConfirmed 應為 true');
  assert.ok(q1.first !== null, 'FINISHED 題有回答時 first 不應為 null');
  assert.strictEqual(q1.first.studentId, 'S001');
});

test('PATCH /api/teacher/questions/:qn/open 開題後計時器已啟動', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [{ subLabel: '' }] }]);
  answersBatchService.stopAll();
  assert.strictEqual(answersBatchService.isRunning('1'), false, '開題前計時器不應存在');

  const { status, data } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/questions/1/open', method: 'PATCH',
    headers: { Cookie: teacherCookie },
  });
  assert.strictEqual(status, 200);
  assert.ok(data.ok);
  assert.strictEqual(answersBatchService.isRunning('1'), true, '開題後計時器應已啟動');
});

test('PATCH /api/teacher/questions/open-all 開題後每題計時器已啟動', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ subLabel: '' }] },
  ]);
  answersBatchService.stopAll();
  assert.strictEqual(answersBatchService.isRunning('1'), false, '開題前題 1 計時器不應存在');
  assert.strictEqual(answersBatchService.isRunning('2'), false, '開題前題 2 計時器不應存在');

  const { status, data } = await request({
    hostname: 'localhost', port,
    path: '/api/teacher/questions/open-all', method: 'PATCH',
    headers: { Cookie: teacherCookie },
  });
  assert.strictEqual(status, 200);
  assert.ok(data.ok);
  assert.strictEqual(data.opened, 2);
  assert.strictEqual(answersBatchService.isRunning('1'), true, '開題後題 1 計時器應已啟動');
  assert.strictEqual(answersBatchService.isRunning('2'), true, '開題後題 2 計時器應已啟動');
});
