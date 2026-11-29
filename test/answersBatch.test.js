process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const service = require('../src/services/answersBatchService');
const questionsStore = require('../src/store/questions');
const answersStore = require('../src/store/answers');
const rankingModule = require('../src/store/ranking');
const activityPhase = require('../src/store/activityPhase');
const submitQueue = require('../src/store/submitQueue');
const serial = require('../src/store/serial');

function makeIo() {
  const events = [];
  return {
    to: (room) => ({
      emit: (event, data) => events.push({ room, event, data }),
    }),
    events,
  };
}

function saveAndAdjudicate(qn, studentId, group, hrOverride) {
  const sn = serial.next();
  const receivedAtHr = hrOverride ?? process.hrtime.bigint();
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

beforeEach(() => {
  questionsStore.clear();
  answersStore.clear();
  submitQueue.reset();
  rankingModule.clear();
  activityPhase.reset();
  serial.reset();
  service.stopAll();
});

test('start() 啟動計時器；stop() 停止計時器', (t, done) => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');
  saveAndAdjudicate('1', 'S001', 1);

  const io = makeIo();
  service.start('1', io);

  setTimeout(() => {
    service.stop('1');
    const pushed = io.events.filter(e => e.event === 'answers:batch');
    assert.ok(pushed.length >= 1, '應至少推送一次 answers:batch');
    done();
  }, 400);
});

test('只有已判定（adjudicatedAt !== null）的回答才觸發推送', (t, done) => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');

  // 儲存一個 adjudicatedAt=null 的回答（尚未判定）
  const sn = serial.next();
  const rawAnswer = {
    questionNumber: '1',
    studentId: 'S001',
    group: 1,
    content: { entries: [{ subLabel: '', text: '未判定' }] },
    receivedAt: Date.now(),
    receivedAtHr: process.hrtime.bigint(),
    serialNumber: sn,
    adjudicatedAt: null,  // 未判定
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: false,
  };
  answersStore.save(rawAnswer);

  const io = makeIo();
  service.start('1', io);

  setTimeout(() => {
    service.stop('1');
    // 無已判定回答，不應推送
    const pushed = io.events.filter(e => e.event === 'answers:batch');
    assert.strictEqual(pushed.length, 0, '無已判定回答，不應推送 answers:batch');
    done();
  }, 400);
});

test('isDuplicate=true 的回答不出現在推送內容', (t, done) => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');

  // 一個正常回答
  saveAndAdjudicate('1', 'S001', 1);

  // 一個重複回答
  const sn = serial.next();
  const dup = {
    questionNumber: '1',
    studentId: 'S002',
    group: 2,
    content: { entries: [{ subLabel: '', text: '重複' }] },
    receivedAt: Date.now(),
    receivedAtHr: process.hrtime.bigint(),
    serialNumber: sn,
    adjudicatedAt: process.hrtime.bigint(),
    result: 'DUPLICATE',
    invalidReason: null,
    isDuplicate: true,
  };
  answersStore.save(dup);

  const io = makeIo();
  service.start('1', io);

  setTimeout(() => {
    service.stop('1');
    const pushed = io.events.filter(e => e.event === 'answers:batch');
    assert.ok(pushed.length >= 1);
    const answers = pushed[pushed.length - 1].data.answers;
    const hasS002 = answers.some(a => a.studentId === 'S002');
    assert.strictEqual(hasS002, false, 'isDuplicate 的回答不應出現');
    done();
  }, 400);
});

test('stopAll() 清除所有計時器', (t, done) => {
  questionsStore.setWorksheet('ws1', [
    { questionNumber: '1', answerCells: [] },
    { questionNumber: '2', answerCells: [] },
  ]);
  questionsStore.updateStatus('1', 'OPEN');
  questionsStore.updateStatus('2', 'OPEN');
  saveAndAdjudicate('1', 'S001', 1);
  saveAndAdjudicate('2', 'S002', 2);

  const io = makeIo();
  service.start('1', io);
  service.start('2', io);
  service.stopAll();

  const countBefore = io.events.length;

  setTimeout(() => {
    // stopAll 後不應再有新事件
    assert.strictEqual(io.events.length, countBefore, 'stopAll 後不應再推送');
    done();
  }, 400);
});

test('推送到 teacher:room 而非廣播', (t, done) => {
  questionsStore.setWorksheet('ws1', [{ questionNumber: '1', answerCells: [] }]);
  questionsStore.updateStatus('1', 'OPEN');
  saveAndAdjudicate('1', 'S001', 1);

  const io = makeIo();
  service.start('1', io);

  setTimeout(() => {
    service.stop('1');
    const pushed = io.events.filter(e => e.event === 'answers:batch');
    assert.ok(pushed.length >= 1);
    for (const p of pushed) {
      assert.strictEqual(p.room, 'teacher:room', '必須推送到 teacher:room');
    }
    done();
  }, 400);
});
