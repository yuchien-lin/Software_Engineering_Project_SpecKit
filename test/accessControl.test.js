const { test } = require('node:test');
const assert = require('node:assert/strict');
const { requireTeacher, requireStudent } = require('../src/middleware/accessControl');

// 輔助：建立模擬 req
function makeReq(session) {
  return { session: session || {} };
}

// 輔助：建立模擬 res
function makeRes() {
  const res = {
    redirectTo: null,
    statusCode: null,
    body: null,
    redirect(url) { this.redirectTo = url; },
    status(code) { this.statusCode = code; return this; },
    send(body) { this.body = body; return this; },
  };
  return res;
}

// --- requireTeacher ---

test('requireTeacher 正常案例：有效教師 Session → 呼叫 next()', () => {
  const req = makeReq({ userId: 'teacher', role: 'teacher', expiresAt: Date.now() + 10000 });
  const res = makeRes();
  let nextCalled = false;
  requireTeacher(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});

test('requireTeacher 邊界案例：無 Session（userId 不存在）→ redirect /teacher/login', () => {
  const req = makeReq({});
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.redirectTo, '/teacher/login');
});

test('requireTeacher：student 角色 Session → 403 權限不足', () => {
  const req = makeReq({ userId: 'S001', role: 'student', expiresAt: Date.now() + 10000 });
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.statusCode, 403);
  assert.ok(res.body.includes('權限不足'));
});

test('requireTeacher 邊界案例：expiresAt 已過 → redirect /teacher/login?expired=1', () => {
  const req = makeReq({ userId: 'teacher', role: 'teacher', expiresAt: Date.now() - 1 });
  const res = makeRes();
  requireTeacher(req, res, () => {});
  assert.strictEqual(res.redirectTo, '/teacher/login?expired=1');
});

// --- requireStudent ---

test('requireStudent 正常案例：有效學生 Session → 呼叫 next()', () => {
  const req = makeReq({ userId: 'S001', role: 'student', expiresAt: Date.now() + 10000 });
  const res = makeRes();
  let nextCalled = false;
  requireStudent(req, res, () => { nextCalled = true; });
  assert.strictEqual(nextCalled, true);
});

test('requireStudent 邊界案例：無 Session → redirect /student/login', () => {
  const req = makeReq({});
  const res = makeRes();
  requireStudent(req, res, () => {});
  assert.strictEqual(res.redirectTo, '/student/login');
});

test('requireStudent 邊界案例：expiresAt 已過 → redirect /student/login?expired=1', () => {
  const req = makeReq({ userId: 'S001', role: 'student', expiresAt: Date.now() - 1 });
  const res = makeRes();
  requireStudent(req, res, () => {});
  assert.strictEqual(res.redirectTo, '/student/login?expired=1');
});
