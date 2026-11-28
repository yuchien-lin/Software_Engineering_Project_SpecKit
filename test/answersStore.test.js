const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

// 重新載入 module 以清空狀態
let answersStore;

function freshStore() {
  // 清除 require 快取，讓每次 beforeEach 得到乾淨 Map
  delete require.cache[require.resolve('../src/store/answers')];
  answersStore = require('../src/store/answers');
}

describe('answersStore', () => {
  beforeEach(() => {
    freshStore();
  });

  it('save 後 findFirst 回傳第一筆', () => {
    const a = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [{ text: '答案' }] },
      receivedAt: Date.now(), receivedAtHr: process.hrtime.bigint(),
      serialNumber: 1, adjudicatedAt: null, result: 'RECEIVED',
      invalidReason: null, isDuplicate: false,
    };
    answersStore.save(a);
    const found = answersStore.findFirst('Q1', 'S1');
    assert.ok(found);
    assert.equal(found.studentId, 'S1');
  });

  it('findFirst 忽略 isDuplicate=true 的筆', () => {
    const a = {
      questionNumber: 'Q1', studentId: 'S1', group: 1,
      content: { entries: [] }, receivedAt: Date.now(),
      receivedAtHr: process.hrtime.bigint(), serialNumber: 1,
      adjudicatedAt: 100n, result: 'RECEIVED', invalidReason: null, isDuplicate: true,
    };
    answersStore.save(a);
    const found = answersStore.findFirst('Q1', 'S1');
    assert.equal(found, null);
  });

  it('getRanking 依 adjudicatedAt 升冪排序', () => {
    const base = { questionNumber: 'Q1', group: 1, content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: 0n, result: 'RECEIVED', invalidReason: null, isDuplicate: false };
    answersStore.save({ ...base, studentId: 'S2', serialNumber: 2, adjudicatedAt: 200n });
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 1, adjudicatedAt: 100n });
    const ranking = answersStore.getRanking('Q1');
    assert.equal(ranking[0].studentId, 'S1');
    assert.equal(ranking[1].studentId, 'S2');
  });

  it('getRanking 相同 adjudicatedAt 時 serialNumber 升冪', () => {
    const base = { questionNumber: 'Q1', group: 1, content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: 0n, result: 'RECEIVED', invalidReason: null, isDuplicate: false, adjudicatedAt: 100n };
    answersStore.save({ ...base, studentId: 'S2', serialNumber: 2 });
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 1 });
    const ranking = answersStore.getRanking('Q1');
    assert.equal(ranking[0].studentId, 'S1');
  });

  it('isDuplicate=true 的答案不出現在 getRanking', () => {
    const base = { questionNumber: 'Q1', group: 1, content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: 0n, result: 'RECEIVED', invalidReason: null, adjudicatedAt: 100n };
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 1, isDuplicate: false });
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 2, isDuplicate: true });
    const ranking = answersStore.getRanking('Q1');
    assert.equal(ranking.length, 1);
  });

  it('getAllByQuestion excludeDuplicates:true 排除重複筆', () => {
    const base = { questionNumber: 'Q1', group: 1, content: { entries: [] }, receivedAt: Date.now(), receivedAtHr: 0n, result: 'RECEIVED', invalidReason: null, adjudicatedAt: null };
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 1, isDuplicate: false });
    answersStore.save({ ...base, studentId: 'S1', serialNumber: 2, isDuplicate: true });
    const all = answersStore.getAllByQuestion('Q1', { excludeDuplicates: true });
    assert.equal(all.length, 1);
    assert.equal(all[0].isDuplicate, false);
  });
});
