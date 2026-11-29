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
const studentsStore = require('../src/store/students');
const answersBatchService = require('../src/services/answersBatchService');

let port;
let teacherCookie;
let student1Cookie;
let student2Cookie;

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

async function loginStudent(studentId, group) {
  const payload = JSON.stringify({ studentId, group });
  const { headers } = await request({
    hostname: 'localhost', port,
    path: '/api/student/login', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
  }, payload);
  return (headers['set-cookie'] || [])[0] || '';
}

function getWithCookie(path, cookie) {
  return request({
    hostname: 'localhost', port,
    path, method: 'GET',
    headers: { Cookie: cookie },
  });
}

function postWithCookie(path, cookie) {
  return request({
    hostname: 'localhost', port,
    path, method: 'POST',
    headers: { Cookie: cookie, 'Content-Length': '0' },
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
  // 重新登入兩位學生（狀態已清除）
  student1Cookie = await loginStudent('S001', 1);
  student2Cookie = await loginStudent('S002', 2);
});

test('結算前：GET /api/student/questions 不含 publishedResults', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');

  const { data } = await getWithCookie('/api/student/questions', student1Cookie);
  assert.ok(data.ok, '回應應為 ok');
  assert.strictEqual(data.publishedResults, undefined, '結算前不應含 publishedResults');
});

test('結算後：GET /api/student/questions 含 publishedResults', async () => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');

  // 存入一筆已判定回答
  const sn = serial.next();
  const hr = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S001', group: 1,
    content: { entries: [{ subLabel: '', text: 'A' }] },
    receivedAt: Date.now(), receivedAtHr: hr, serialNumber: sn,
    adjudicatedAt: hr, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });
  rankingModule.updateProvisionalRanking('1');

  await postWithCookie('/api/teacher/settle', teacherCookie);

  const { data } = await getWithCookie('/api/student/questions', student1Cookie);
  assert.ok(data.ok);
  assert.ok(Array.isArray(data.publishedResults), '結算後應含 publishedResults');
  assert.ok(data.publishedResults.length > 0);
});

test('GET /api/student/questions 不洩漏其他學生的回答內容（FR-015, FR-016）', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');

  const sn1 = serial.next();
  const hr1 = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S001', group: 1,
    content: { entries: [{ subLabel: '', text: 'S001的答案' }] },
    receivedAt: Date.now(), receivedAtHr: hr1, serialNumber: sn1,
    adjudicatedAt: hr1, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });

  const sn2 = serial.next();
  const hr2 = process.hrtime.bigint();
  answersStore.save({
    questionNumber: '1', studentId: 'S002', group: 2,
    content: { entries: [{ subLabel: '', text: 'S002的答案' }] },
    receivedAt: Date.now(), receivedAtHr: hr2, serialNumber: sn2,
    adjudicatedAt: hr2, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
  });
  rankingModule.updateProvisionalRanking('1');

  await postWithCookie('/api/teacher/settle', teacherCookie);

  // 以 S001 身份取得學生問題清單
  const { data } = await getWithCookie('/api/student/questions', student1Cookie);
  assert.ok(data.ok);

  // 序列化整個回應，確認不含對方答案文字
  const responseText = JSON.stringify(data);
  assert.ok(!responseText.includes('S002的答案'), '不應洩漏 S002 的答案內容');
  assert.ok(!responseText.includes('S001的答案'), '不應洩漏 S001 的答案內容（student endpoint 不提供answer內容）');
});
