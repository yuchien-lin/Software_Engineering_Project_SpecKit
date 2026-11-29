const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking', '../src/store/serial'].forEach((m) => {
    delete require.cache[require.resolve(m)];
  });
  const submitQueue = require('../src/store/submitQueue');
  const answersStore = require('../src/store/answers');
  return { submitQueue, answersStore };
}

describe('submitQueue', () => {
  it('enqueue/dequeueAll 保持 FIFO 順序', () => {
    const { submitQueue } = freshModules();
    const a1 = { questionNumber: 'Q1', studentId: 'S1', serialNumber: 1, receivedAtHr: 100n, isDuplicate: false };
    const a2 = { questionNumber: 'Q1', studentId: 'S2', serialNumber: 2, receivedAtHr: 200n, isDuplicate: false };
    submitQueue.enqueue(a1);
    submitQueue.enqueue(a2);
    const items = submitQueue.dequeueAll();
    assert.equal(items[0].studentId, 'S1');
    assert.equal(items[1].studentId, 'S2');
  });

  it('processAll 第一次出現的組合不標記 isDuplicate', () => {
    const { submitQueue, answersStore } = freshModules();
    const a = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(),
      receivedAtHr: 100n, serialNumber: 1,
      adjudicatedAt: null, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
    };
    answersStore.save(a);
    submitQueue.enqueue(a);
    submitQueue.processAll();
    assert.equal(a.isDuplicate, false);
  });

  it('第二次相同組合標記 isDuplicate=true', () => {
    const { submitQueue, answersStore } = freshModules();
    const base = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(),
      receivedAtHr: 100n, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
    };
    const a1 = { ...base, serialNumber: 1, adjudicatedAt: null };
    const a2 = { ...base, serialNumber: 2, adjudicatedAt: null };
    answersStore.save(a1);
    answersStore.save(a2);
    submitQueue.enqueue(a1);
    submitQueue.enqueue(a2);
    submitQueue.processAll();
    assert.equal(a1.isDuplicate, false);
    assert.equal(a2.isDuplicate, true);
  });

  it('adjudicatedAt === receivedAtHr + 0n', () => {
    const { submitQueue, answersStore } = freshModules();
    const hr = process.hrtime.bigint();
    const a = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(),
      receivedAtHr: hr, serialNumber: 1,
      adjudicatedAt: null, result: 'RECEIVED', invalidReason: null, isDuplicate: false,
    };
    answersStore.save(a);
    submitQueue.enqueue(a);
    submitQueue.processAll();
    assert.equal(a.adjudicatedAt, hr + 0n);
  });
});
