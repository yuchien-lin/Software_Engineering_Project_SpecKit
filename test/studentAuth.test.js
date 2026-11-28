process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SESSION_SECRET';

const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { loginOrReconnect } = require('../src/services/studentAuth');
const studentsStore = require('../src/store/students');

// Mock Session Store（模擬 express-session MemoryStore 公開 API）
function makeMockSessionStore(initialSessions) {
  const store = Object.assign({}, initialSessions || {});
  return {
    all: (cb) => cb(null, store),
    destroy: (sid, cb) => {
      delete store[sid];
      cb(null);
    },
    _store: store,
  };
}

// Mock req
function makeReq(sessionStore) {
  const session = {};
  session.destroy = (cb) => cb(null);
  return { session, sessionStore };
}

beforeEach(() => {
  studentsStore.getAll().clear();
});

// --- T018: 基本 loginOrReconnect 測試 ---

test('loginOrReconnect 正常案例：首次登入 → 建立學生紀錄、session 設定 userId', async () => {
  const mockStore = makeMockSessionStore();
  const req = makeReq(mockStore);
  const result = await loginOrReconnect('S001', 1, mockStore, req);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.studentId, 'S001');
  assert.strictEqual(result.group, 1);
  assert.strictEqual(result.reconnected, false);
  assert.ok(studentsStore.get('S001'), '學生紀錄應建立');
  assert.strictEqual(studentsStore.get('S001').group, 1);
  assert.strictEqual(req.session.userId, 'S001');
  assert.strictEqual(req.session.role, 'student');
});

test('loginOrReconnect 重新連線（同組別）→ reconnected: true，作答紀錄保留', async () => {
  // 預先建立學生紀錄（模擬既有作答紀錄）
  studentsStore.set('S001', {
    studentId: 'S001',
    group: 1,
    connectionStatus: 'waiting',
    firstLoginAt: new Date(),
    score: 10,
  });
  const mockStore = makeMockSessionStore({ 'old-sid': { userId: 'S001', role: 'student' } });
  const req = makeReq(mockStore);
  const result = await loginOrReconnect('S001', 1, mockStore, req);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.reconnected, true);
  // 作答紀錄（score）應保留
  assert.strictEqual(studentsStore.get('S001').score, 10, '作答紀錄應保留');
  // 舊 Session 應被銷毀
  assert.strictEqual(Object.keys(mockStore._store).length, 0, '舊 Session 應被踢除');
});

test('loginOrReconnect 邊界案例：同學號+不同組別 → 傳回錯誤附原組別', async () => {
  studentsStore.set('S001', {
    studentId: 'S001',
    group: 1,
    connectionStatus: 'waiting',
    firstLoginAt: new Date(),
  });
  const mockStore = makeMockSessionStore();
  const req = makeReq(mockStore);
  const result = await loginOrReconnect('S001', 2, mockStore, req);

  assert.strictEqual(result.ok, false);
  assert.ok(result.error.includes('第 1 組'), `錯誤訊息應含「第 1 組」，實際：${result.error}`);
  assert.strictEqual(result.registeredGroup, 1);
});

// --- T023: Phase 6 — 第二裝置登入踢除 ---

test('T023 同學號第二裝置登入 → 舊 Session 被踢除、新 Session 建立、作答紀錄保留', async () => {
  studentsStore.set('S002', {
    studentId: 'S002',
    group: 2,
    connectionStatus: 'waiting',
    firstLoginAt: new Date(),
    score: 5,
  });

  // 模擬舊 Session 存在
  const mockStore = makeMockSessionStore({ 'old-sid-A': { userId: 'S002', role: 'student' } });
  const req = makeReq(mockStore);
  const result = await loginOrReconnect('S002', 2, mockStore, req);

  assert.strictEqual(result.ok, true);
  assert.strictEqual(result.reconnected, true);

  // 舊 Session 應被完全銷毀
  assert.strictEqual(
    Object.keys(mockStore._store).length,
    0,
    '舊 Session 應全部被銷毀'
  );

  // 新 Session 應設定 userId
  assert.strictEqual(req.session.userId, 'S002');

  // 作答紀錄（score）應保留
  assert.strictEqual(studentsStore.get('S002').score, 5, '作答紀錄應保留');
});
