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

  it('同一學生對同一題連續送出兩次：兩次均 RECEIVED，第二筆 isDuplicate=true，getRanking 只出現一次', (t, done) => {
    questionsStore.updateStatus('Q1', 'OPEN');

    delete require.cache[require.resolve('../src/routes/student')];
    const router = require('../src/routes/student');

    const layer = router.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
    const handlers = layer.route.stack.map((s) => s.handle);
    const handler = handlers[handlers.length - 1];

    const req1 = {
      session: { userId: 'S1', expiresAt: Date.now() + 60000 },
      body: { questionNumber: 'Q1', content: { entries: [{ text: '第一次答案' }] } },
    };
    const res1 = makeRes();
    handler(req1, res1, (err) => { if (err) done(err); });

    setImmediate(() => {
      assert.equal(res1._body.ok, true, '第一次應回 ok:true');
      assert.equal(res1._body.result, 'RECEIVED', '第一次應回 RECEIVED');

      delete require.cache[require.resolve('../src/routes/student')];
      const router2 = require('../src/routes/student');
      const layer2 = router2.stack.find((l) => l.route && l.route.path === '/api/student/answers' && l.route.methods.post);
      const handler2 = layer2.route.stack.map((s) => s.handle).at(-1);

      const req2 = {
        session: { userId: 'S1', expiresAt: Date.now() + 60000 },
        body: { questionNumber: 'Q1', content: { entries: [{ text: '第二次答案' }] } },
      };
      const res2 = makeRes();
      handler2(req2, res2, (err) => { if (err) done(err); });

      setImmediate(() => {
        assert.equal(res2._body.ok, true, '第二次應回 ok:true');
        assert.equal(res2._body.result, 'RECEIVED', '第二次應回 RECEIVED');

        submitQueue.processAll();

        const all = answersStore.getAllByQuestion('Q1', {});
        assert.equal(all.length, 2, 'AnswerStore 應有 2 筆');
        const sorted = [...all].sort((a, b) => a.serialNumber - b.serialNumber);
        assert.equal(sorted[0].isDuplicate, false, '第一筆（serialNumber 小）不應為重複');
        assert.equal(sorted[1].isDuplicate, true, '第二筆（serialNumber 大）應標記 isDuplicate=true');

        const ranking = answersStore.getRanking('Q1');
        const student1Entries = ranking.filter((a) => a.studentId === 'S1');
        assert.equal(student1Entries.length, 1, 'getRanking 中 S1 只應出現 1 次');
        assert.equal(student1Entries[0].serialNumber, sorted[0].serialNumber, 'getRanking 中應為 serialNumber 較小的第一筆');

        done();
      });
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

describe('delayMs → adjudicatedAt 計算', () => {
  it('delayMs=2000 時 adjudicatedAt = receivedAtHr + 2_000_000_000n', () => {
    ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking',
     '../src/store/serial'].forEach(m => { delete require.cache[require.resolve(m)]; });
    const submitQueue = require('../src/store/submitQueue');
    const answersStore = require('../src/store/answers');
    const hr = 1000000n;
    const answer = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: hr,
      serialNumber: 1, adjudicatedAt: null, result: 'RECEIVED',
      invalidReason: null, isDuplicate: false, delayMs: 2000,
    };
    answersStore.save(answer);
    submitQueue.enqueue(answer);
    submitQueue.processAll();
    const ranking = answersStore.getAdjudicatedRanking('Q1');
    assert.equal(ranking.length, 1);
    assert.equal(ranking[0].adjudicatedAt, hr + 2_000_000_000n);
  });

  it('delayMs 未設定時 adjudicatedAt = receivedAtHr', () => {
    ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking',
     '../src/store/serial'].forEach(m => { delete require.cache[require.resolve(m)]; });
    const submitQueue = require('../src/store/submitQueue');
    const answersStore = require('../src/store/answers');
    const hr = 5000000n;
    const answer = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: hr,
      serialNumber: 1, adjudicatedAt: null, result: 'RECEIVED',
      invalidReason: null, isDuplicate: false,
    };
    answersStore.save(answer);
    submitQueue.enqueue(answer);
    submitQueue.processAll();
    const ranking = answersStore.getAdjudicatedRanking('Q1');
    assert.equal(ranking.length, 1);
    assert.equal(ranking[0].adjudicatedAt, hr);
  });
});
