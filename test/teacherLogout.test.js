process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SESSION_SECRET';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { logout } = require('../src/services/teacherLogout');
const studentsStore = require('../src/store/students');

// 製作帶有 destroy 方法的 mock req
function makeReq(sessionData) {
  const session = Object.assign({}, sessionData || {});
  session.destroy = (cb) => {
    Object.keys(session).forEach((k) => { if (k !== 'destroy') delete session[k]; });
    cb(null);
  };
  return { session };
}

// 製作 mock res
function makeRes() {
  const res = {};
  res.json = (data) => { res.body = data; return res; };
  return res;
}

test('teacherLogout 正常案例：有效 Session logout → { ok: true }', async () => {
  const req = makeReq({ userId: 'teacher', role: 'teacher' });
  const res = makeRes();
  await logout(req, res);
  assert.deepEqual(res.body, { ok: true });
});

test('teacherLogout 邊界案例：空 Session logout → 不拋出例外', async () => {
  const req = makeReq({});
  const res = makeRes();
  await assert.doesNotReject(() => logout(req, res));
});

test('teacherLogout 不影響學生 Map', async () => {
  studentsStore.set('S003', {
    studentId: 'S003',
    group: 1,
    connectionStatus: 'waiting',
    firstLoginAt: new Date(),
  });
  const req = makeReq({ userId: 'teacher', role: 'teacher' });
  const res = makeRes();
  await logout(req, res);
  assert.ok(studentsStore.get('S003'), '學生紀錄應保留');
  studentsStore.del('S003');
});
