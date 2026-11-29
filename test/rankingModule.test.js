process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking', '../src/store/serial'].forEach((m) => {
    delete require.cache[require.resolve(m)];
  });
  const answersStore = require('../src/store/answers');
  const rankingModule = require('../src/store/ranking');
  const submitQueue = require('../src/store/submitQueue');
  return { answersStore, rankingModule, submitQueue };
}

function makeAnswer(studentId, group, questionNumber, serialNumber, hr) {
  return {
    questionNumber, studentId, group,
    content: { entries: [] },
    receivedAt: Date.now(),
    receivedAtHr: hr || BigInt(serialNumber * 100),
    serialNumber,
    adjudicatedAt: null,
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: false,
  };
}

describe('rankingModule', () => {
  let answersStore, rankingModule, submitQueue;

  beforeEach(() => {
    ({ answersStore, rankingModule, submitQueue } = freshModules());
  });

  it('updateProvisionalRanking 後 getProvisionalFirst 回傳正確結果', () => {
    const a = makeAnswer('S1', 1, 'Q1', 1);
    answersStore.save(a);
    submitQueue.enqueue(a);
    submitQueue.processAll();
    rankingModule.updateProvisionalRanking('Q1');
    const first = rankingModule.getProvisionalFirst('Q1');
    assert.ok(first);
    assert.equal(first.studentId, 'S1');
  });

  it('finalizeRanking 後 getFinalFirst 回傳正確 studentId 與 group', () => {
    const a = makeAnswer('S1', 2, 'Q1', 1);
    answersStore.save(a);
    submitQueue.enqueue(a);
    submitQueue.processAll();
    rankingModule.finalizeRanking('Q1');
    const first = rankingModule.getFinalFirst('Q1');
    assert.ok(first);
    assert.equal(first.studentId, 'S1');
    assert.equal(first.group, 2);
  });

  it('佇列為空時 finalizeRanking 不拋出例外且 getFinalFirst 回傳 null', () => {
    assert.doesNotThrow(() => rankingModule.finalizeRanking('Q1'));
    const first = rankingModule.getFinalFirst('Q1');
    assert.equal(first, null);
  });

  it('多位學生送出，第一名為最先 adjudicatedAt 者', () => {
    const a1 = makeAnswer('S1', 1, 'Q1', 1, 100n);
    const a2 = makeAnswer('S2', 2, 'Q1', 2, 200n);
    answersStore.save(a1);
    answersStore.save(a2);
    submitQueue.enqueue(a1);
    submitQueue.enqueue(a2);
    submitQueue.processAll();
    rankingModule.finalizeRanking('Q1');
    const first = rankingModule.getFinalFirst('Q1');
    assert.equal(first.studentId, 'S1');
  });

  it('駁回第一名後 getFinalFirst 遞補第二名', () => {
    delete require.cache[require.resolve('../src/store/rejections')];
    const rejectionsStore = require('../src/store/rejections');
    rejectionsStore.clear();
    const a1 = makeAnswer('S1', 1, 'Q1', 1, 100n);
    const a2 = makeAnswer('S2', 2, 'Q1', 2, 200n);
    answersStore.save(a1);
    answersStore.save(a2);
    submitQueue.enqueue(a1);
    submitQueue.enqueue(a2);
    submitQueue.processAll();
    rankingModule.finalizeRanking('Q1');
    rejectionsStore.reject('Q1', 1);
    const first = rankingModule.getFinalFirst('Q1');
    assert.equal(first.studentId, 'S2');
    rejectionsStore.clear();
  });

  it('全部駁回後 getFinalFirst 回 null', () => {
    delete require.cache[require.resolve('../src/store/rejections')];
    const rejectionsStore = require('../src/store/rejections');
    rejectionsStore.clear();
    const a1 = makeAnswer('S1', 1, 'Q1', 1, 100n);
    answersStore.save(a1);
    submitQueue.enqueue(a1);
    submitQueue.processAll();
    rankingModule.finalizeRanking('Q1');
    rejectionsStore.reject('Q1', 1);
    const first = rankingModule.getFinalFirst('Q1');
    assert.equal(first, null);
    rejectionsStore.clear();
  });

  it('無駁回時 getFinalFirst 結果與駁回前相同', () => {
    delete require.cache[require.resolve('../src/store/rejections')];
    const rejectionsStore = require('../src/store/rejections');
    rejectionsStore.clear();
    const a1 = makeAnswer('S1', 1, 'Q1', 1, 100n);
    const a2 = makeAnswer('S2', 2, 'Q1', 2, 200n);
    answersStore.save(a1);
    answersStore.save(a2);
    submitQueue.enqueue(a1);
    submitQueue.enqueue(a2);
    submitQueue.processAll();
    rankingModule.finalizeRanking('Q1');
    const first = rankingModule.getFinalFirst('Q1');
    assert.equal(first.studentId, 'S1');
    rejectionsStore.clear();
  });

  it('getAdjudicatedRanking 以 adjudicatedAt 排序', () => {
    const a1 = makeAnswer('S1', 1, 'Q1', 1, 200n);
    const a2 = makeAnswer('S2', 2, 'Q1', 2, 100n);
    a1.adjudicatedAt = 200n;
    a2.adjudicatedAt = 100n;
    answersStore.save(a1);
    answersStore.save(a2);
    const ranking = answersStore.getAdjudicatedRanking('Q1');
    assert.equal(ranking[0].studentId, 'S2');
    assert.equal(ranking[1].studentId, 'S1');
  });
});
