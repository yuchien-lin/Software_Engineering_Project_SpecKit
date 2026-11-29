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
const activityPhase = require('../src/store/activityPhase');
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
  activityPhase.reset();
  serial.reset();
  answersBatchService.stopAll();
});

function postWithCookie(path, cookie, body = null) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : '';
    const headers = cookie ? { Cookie: cookie } : {};
    if (body) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    } else {
      headers['Content-Length'] = '0';
    }
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path,
      method: 'POST',
      headers,
    };
    const req = http.request(opts, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        let parsed;
        try { parsed = JSON.parse(data); } catch { parsed = null; }
        resolve({ status: res.statusCode, data: parsed });
      });
    });
    req.on('error', reject);
    if (body) req.write(payload);
    req.end();
  });
}

function saveAndAdjudicate(qn, studentId, group) {
  const sn = serial.next();
  const receivedAtHr = process.hrtime.bigint();
  const answer = {
    questionNumber: qn,
    studentId,
    group,
    content: { entries: [{ subLabel: '', text: '答案' }] },
    receivedAt: Date.now(),
    receivedAtHr,
    serialNumber: sn,
    adjudicatedAt: receivedAtHr,
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: false,
  };
  answersStore.save(answer);
  rankingModule.updateProvisionalRanking(qn);
  return answer;
}

test('POST /api/teacher/settle：正常結算（OPEN→FINISH→公布）', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  saveAndAdjudicate('1', 'S001', 1);

  const { status, data } = await postWithCookie('/api/teacher/settle', teacherCookie);
  assert.strictEqual(status, 200);
  assert.strictEqual(data.ok, true);
  assert.ok(Array.isArray(data.results));
  const r = data.results.find(x => x.questionNumber === '1');
  assert.ok(r);
  assert.strictEqual(r.first.studentId, 'S001');
  assert.strictEqual(questionsStore.get('1').status, 'FINISHED');
  assert.ok(activityPhase.getPublished().includes('1'));
});

test('POST /api/teacher/settle：409 重複結算', async () => {
  questionsStore.setWorksheet('ws1', []);
  activityPhase.setSettling(true);

  const { status, data } = await postWithCookie('/api/teacher/settle', teacherCookie);
  assert.strictEqual(status, 409);
  assert.strictEqual(data.ok, false);

  activityPhase.setSettling(false);
});

test('POST /api/teacher/settle：無有效回答時 first 為 null', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  // 無回答

  const { data } = await postWithCookie('/api/teacher/settle', teacherCookie);
  const r = data.results.find(x => x.questionNumber === '1');
  assert.strictEqual(r.first, null);
});

test('POST /api/teacher/settle：finally 確保 isSettling 恢復 false', async () => {
  questionsStore.setWorksheet('ws1', []);
  await postWithCookie('/api/teacher/settle', teacherCookie);
  assert.strictEqual(activityPhase.isSettling(), false);
});

test('POST /api/teacher/settle：結算前已手動 FINISHED 未公布的題目，結算後出現在 results', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ subLabel: '' }] },
  ]);
  // 題 1 已被手動停止
  questionsStore.updateStatus('1', 'OPEN');
  questionsStore.updateStatus('1', 'FINISHED');
  rankingModule.finalizeRanking('1');
  // 題 2 OPEN，待結算
  questionsStore.updateStatus('2', 'OPEN');
  saveAndAdjudicate('2', 'S002', 2);

  const { data } = await postWithCookie('/api/teacher/settle', teacherCookie);
  const qns = data.results.map(r => r.questionNumber);
  assert.ok(qns.includes('1'));
  assert.ok(qns.includes('2'));
  assert.ok(activityPhase.getPublished().includes('1'));
  assert.ok(activityPhase.getPublished().includes('2'));
});

test('POST /api/teacher/settle：_published 只增不減（再次結算新題目，舊題目仍在）', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  await postWithCookie('/api/teacher/settle', teacherCookie);
  assert.ok(activityPhase.getPublished().includes('1'));

  // 開放新題並再次結算
  questionsStore.updateStatus('2', 'OPEN');
  await postWithCookie('/api/teacher/settle', teacherCookie);
  assert.ok(activityPhase.getPublished().includes('1'));
  assert.ok(activityPhase.getPublished().includes('2'));
});
