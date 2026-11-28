process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking', '../src/store/serial', '../src/store/questions', '../src/store/students'].forEach((m) => {
    try { delete require.cache[require.resolve(m)]; } catch (_) {}
  });
  const submitQueue = require('../src/store/submitQueue');
  const answersStore = require('../src/store/answers');
  const questionsStore = require('../src/store/questions');
  const studentsStore = require('../src/store/students');
  const serial = require('../src/store/serial');
  serial.reset();
  return { submitQueue, answersStore, questionsStore, studentsStore };
}

function makeRes() {
  const res = {
    _status: 200, _body: null,
    status(code) { this._status = code; return this; },
    json(body) { this._body = body; return this; },
  };
  return res;
}

describe('POST /api/student/answers 路由邏輯', () => {
  let submitQueue, answersStore, questionsStore, studentsStore;

  beforeEach(() => {
    ({ submitQueue, answersStore, questionsStore, studentsStore } = freshModules());
    questionsStore.setWorksheet('fake', [
      { questionNumber: 'Q1', answerCells: [{ subLabel: '(1)', rowIndex: 0, columnIndex: 0 }] },
    ]);
  });

  it('題目開放中：回 { ok: true, result: "RECEIVED" }', (t, done) => {
    questionsStore.updateStatus('Q1', 'OPEN');

    // 重新載入 student 路由（確保使用同一份 store 實例需要 require.cache 操作）
    delete require.cache[require.resolve('../src/routes/student')];
    const router = require('../src/routes/student');

    const req = {
      session: { userId: 'S1', expiresAt: Date.now() + 60000 },
      body: { questionNumber: 'Q1', content: { entries: [{ text: '答案' }] } },
    };
    const res = makeRes();
    // 找到 POST /api/student/answers 的 handler
    const layer = router.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
    assert.ok(layer, '找不到 POST /api/student/answers 路由');
    const handlers = layer.route.stack.map((s) => s.handle);
    // 跳過 requireStudentApi，直接執行 route handler
    const handler = handlers[handlers.length - 1];
    handler(req, res, (err) => { if (err) done(err); });
    setImmediate(() => {
      assert.equal(res._body.ok, true);
      assert.equal(res._body.result, 'RECEIVED');
      done();
    });
  });

  it('題目已截止：回 { ok: false, result: "FINISHED" }', (t, done) => {
    questionsStore.updateStatus('Q1', 'OPEN');
    questionsStore.updateStatus('Q1', 'FINISHED');

    delete require.cache[require.resolve('../src/routes/student')];
    const router = require('../src/routes/student');

    const req = {
      session: { userId: 'S1', expiresAt: Date.now() + 60000 },
      body: { questionNumber: 'Q1', content: { entries: [{ text: '答案' }] } },
    };
    const res = makeRes();
    const layer = router.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
    const handlers = layer.route.stack.map((s) => s.handle);
    const handler = handlers[handlers.length - 1];
    handler(req, res, (err) => { if (err) done(err); });
    setImmediate(() => {
      assert.equal(res._body.ok, false);
      assert.equal(res._body.result, 'FINISHED');
      done();
    });
  });

  it('空白答案：回 { ok: false, result: "INVALID" }', (t, done) => {
    questionsStore.updateStatus('Q1', 'OPEN');

    delete require.cache[require.resolve('../src/routes/student')];
    const router = require('../src/routes/student');

    const req = {
      session: { userId: 'S1', expiresAt: Date.now() + 60000 },
      body: { questionNumber: 'Q1', content: { entries: [{ text: '   ' }] } },
    };
    const res = makeRes();
    const layer = router.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
    const handlers = layer.route.stack.map((s) => s.handle);
    const handler = handlers[handlers.length - 1];
    handler(req, res, (err) => { if (err) done(err); });
    setImmediate(() => {
      assert.equal(res._body.ok, false);
      assert.equal(res._body.result, 'INVALID');
      done();
    });
  });

  it('超 300 字答案：回 { ok: false, result: "INVALID" }', (t, done) => {
    questionsStore.updateStatus('Q1', 'OPEN');

    delete require.cache[require.resolve('../src/routes/student')];
    const router = require('../src/routes/student');

    const req = {
      session: { userId: 'S1', expiresAt: Date.now() + 60000 },
      body: { questionNumber: 'Q1', content: { entries: [{ text: '一'.repeat(301) }] } },
    };
    const res = makeRes();
    const layer = router.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
    const handlers = layer.route.stack.map((s) => s.handle);
    const handler = handlers[handlers.length - 1];
    handler(req, res, (err) => { if (err) done(err); });
    setImmediate(() => {
      assert.equal(res._body.ok, false);
      assert.equal(res._body.result, 'INVALID');
      done();
    });
  });

  it('Session 過期：requireStudentApi 回 401', () => {
    const { requireStudentApi } = require('../src/middleware/accessControl');
    const req = { session: { userId: 'S1', expiresAt: Date.now() - 1000 } };
    const res = makeRes();
    let nextCalled = false;
    requireStudentApi(req, res, () => { nextCalled = true; });
    assert.equal(nextCalled, false);
    assert.equal(res._status, 401);
  });
});
