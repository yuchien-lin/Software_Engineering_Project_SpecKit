process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshAll() {
  ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking', '../src/store/serial', '../src/store/questions', '../src/store/students'].forEach((m) => {
    try { delete require.cache[require.resolve(m)]; } catch (_) {}
  });
  const serial = require('../src/store/serial');
  serial.reset();
  const questionsStore = require('../src/store/questions');
  const answersStore = require('../src/store/answers');
  const rankingModule = require('../src/store/ranking');
  const submitQueue = require('../src/store/submitQueue');

  questionsStore.setWorksheet('fake', [
    { questionNumber: 'Q1', answerCells: [{ subLabel: '', rowIndex: 0, columnIndex: 0 }] },
  ]);
  questionsStore.updateStatus('Q1', 'OPEN');

  return { serial, questionsStore, answersStore, rankingModule, submitQueue };
}

function submitAnswer(deps, studentId, group, questionNumber) {
  const { serial, answersStore, submitQueue } = deps;
  const sn = serial.next();
  const hr = process.hrtime.bigint();
  const answer = {
    questionNumber, studentId, group,
    content: { entries: [{ subLabel: '', text: '答案' }] },
    receivedAt: Date.now(),
    receivedAtHr: hr,
    serialNumber: sn,
    adjudicatedAt: null,
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: false,
  };
  answersStore.save(answer);
  submitQueue.enqueue(answer);
}

function finishQuestion(deps, questionNumber) {
  const { questionsStore, submitQueue, rankingModule } = deps;
  questionsStore.updateStatus(questionNumber, 'FINISHED');
  submitQueue.processAll();
  rankingModule.finalizeRanking(questionNumber);
}

describe('rankingIntegration', () => {
  it('(a) 三位學生依序送出，關題後 getFinalFirst 為最先送出者', () => {
    const deps = freshAll();
    submitAnswer(deps, 'SA', 1, 'Q1');
    submitAnswer(deps, 'SB', 2, 'Q1');
    submitAnswer(deps, 'SC', 3, 'Q1');
    finishQuestion(deps, 'Q1');
    const first = deps.rankingModule.getFinalFirst('Q1');
    assert.ok(first, '應有第一名');
    assert.equal(first.studentId, 'SA');
    assert.equal(first.group, 1);
  });

  it('(b) 同一學生送出兩次只採第一筆', () => {
    const deps = freshAll();
    submitAnswer(deps, 'SA', 1, 'Q1');
    submitAnswer(deps, 'SA', 1, 'Q1'); // 重複送出
    finishQuestion(deps, 'Q1');
    const ranking = deps.answersStore.getRanking('Q1');
    assert.equal(ranking.length, 1, '去重後只應有一筆');
    assert.equal(ranking[0].studentId, 'SA');
  });

  it('(c) 同組兩位學生各自送出，第一名的 group 正確', () => {
    const deps = freshAll();
    submitAnswer(deps, 'SA', 5, 'Q1');
    submitAnswer(deps, 'SB', 5, 'Q1');
    finishQuestion(deps, 'Q1');
    const first = deps.rankingModule.getFinalFirst('Q1');
    assert.ok(first);
    assert.equal(first.group, 5);
    assert.equal(first.studentId, 'SA'); // 先送出者為第一名
  });

  it('(d) 關題時佇列已空仍能確定第一名', () => {
    const deps = freshAll();
    submitAnswer(deps, 'SA', 1, 'Q1');
    // 先 processAll（模擬 setImmediate 已跑完），再 finish
    deps.submitQueue.processAll();
    // 此時佇列已空，finishQuestion 中的 processAll 是 no-op
    deps.questionsStore.updateStatus('Q1', 'FINISHED');
    assert.doesNotThrow(() => {
      deps.submitQueue.processAll();
      deps.rankingModule.finalizeRanking('Q1');
    });
    const first = deps.rankingModule.getFinalFirst('Q1');
    assert.ok(first, '佇列已空但仍應有第一名');
    assert.equal(first.studentId, 'SA');
  });
});
