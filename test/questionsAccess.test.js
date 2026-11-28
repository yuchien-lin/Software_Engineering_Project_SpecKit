process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requireTeacher } = require('../src/middleware/accessControl');

function makeApiReq(session, path) {
  return { session: session || {}, path, url: path };
}

function makeRes() {
  const res = {
    redirectTo: null,
    statusCode: null,
    body: null,
    redirect(url) { this.redirectTo = url; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
    json(body) { this.body = body; return this; },
  };
  return res;
}

test('未登入者呼叫 GET /api/teacher/worksheets 被拒絕（403）', () => {
  const req = makeApiReq({}, '/api/teacher/worksheets');
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.statusCode, 403);
});

test('學生身分呼叫 POST /api/teacher/import 被拒絕（403）', () => {
  const req = makeApiReq({ userId: 'S001', role: 'student', expiresAt: Date.now() + 10000 }, '/api/teacher/import');
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.statusCode, 403);
});

test('未登入者呼叫 API 端點時不 redirect（回傳 JSON）', () => {
  const req = makeApiReq({}, '/api/teacher/questions');
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.redirectTo, null);
  assert.strictEqual(res.statusCode, 403);
});

test('有效教師 Session 呼叫 API 端點時呼叫 next()', () => {
  const req = makeApiReq({ userId: 'teacher', role: 'teacher', expiresAt: Date.now() + 10000 }, '/api/teacher/worksheets');
  const res = makeRes();
  let nextCalled = false;
  requireTeacher(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});
