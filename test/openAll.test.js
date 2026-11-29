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

let baseUrl;
let teacherCookie;

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      baseUrl = `http://localhost:${httpServer.address().port}`;
      resolve();
    });
  });

  // 登入取得教師 Session Cookie
  const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
  const cookie = await new Promise((resolve, reject) => {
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
  teacherCookie = cookie;
});

after(async () => {
  await new Promise((resolve, reject) => {
    httpServer.close((err) => (err ? reject(err) : resolve()));
  });
});

beforeEach(() => {
  questionsStore.clear();
});

function patchWithCookie(path, cookie) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path,
      method: 'PATCH',
      headers: cookie ? { Cookie: cookie } : {},
    };
    const req = http.request(opts, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => {
        let data;
        try { data = JSON.parse(body); } catch { data = null; }
        resolve({ status: res.statusCode, data });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('PATCH /api/teacher/questions/open-all：只有 CLOSED 題目變 OPEN，opened 數量正確', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ subLabel: '' }] },
    { questionNumber: '3', answerCells: [{ subLabel: '' }] },
  ]);
  // 預先開放第 1 題
  questionsStore.updateStatus('1', 'OPEN');

  const { status, data } = await patchWithCookie('/api/teacher/questions/open-all', teacherCookie);
  assert.strictEqual(status, 200);
  assert.strictEqual(data.ok, true);
  assert.strictEqual(data.opened, 2); // 只有題 2、3 是 CLOSED

  const all = questionsStore.getAll();
  for (const q of all) {
    assert.strictEqual(q.status, 'OPEN');
  }
});

test('PATCH /api/teacher/questions/open-all：無 CLOSED 題目時 opened: 0，仍回 200', async () => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [{ subLabel: '' }] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');

  const { status, data } = await patchWithCookie('/api/teacher/questions/open-all', teacherCookie);
  assert.strictEqual(status, 200);
  assert.strictEqual(data.ok, true);
  assert.strictEqual(data.opened, 0);
});

test('PATCH /api/teacher/questions/open-all：學生身分回 403', async () => {
  // 以學生身分登入
  const payload = JSON.stringify({ studentId: 'S001', group: 1 });
  const studentCookie = await new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path: '/api/student/login',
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

  const { status } = await patchWithCookie('/api/teacher/questions/open-all', studentCookie);
  assert.strictEqual(status, 403);
});
