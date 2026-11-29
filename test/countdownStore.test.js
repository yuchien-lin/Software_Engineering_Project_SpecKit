'use strict';
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

function freshModule() {
  delete require.cache[require.resolve('../src/store/countdown')];
  return require('../src/store/countdown');
}

describe('countdownStore', () => {
  let store;
  before(() => { store = freshModule(); });

  it('getRemaining 無計時器時回 null', () => {
    assert.equal(store.getRemaining('Q1'), null);
  });

  it('start 後 getRemaining 回傳正整數', (t, done) => {
    store.start('Q1', 10, Date.now(), () => {});
    const r = store.getRemaining('Q1');
    assert.ok(r !== null && r > 0 && r <= 10000);
    store.cancel('Q1');
    done();
  });

  it('cancel 後 getRemaining 回 null', () => {
    store.start('Q2', 60, Date.now(), () => {});
    store.cancel('Q2');
    assert.equal(store.getRemaining('Q2'), null);
  });

  it('cancelAll 清除所有計時器', () => {
    store.start('Q3', 60, Date.now(), () => {});
    store.start('Q4', 60, Date.now(), () => {});
    store.cancelAll();
    assert.equal(store.getRemaining('Q3'), null);
    assert.equal(store.getRemaining('Q4'), null);
  });

  it('remaining <= 0 時立即觸發 onExpire', () => {
    let called = false;
    store.start('Q5', 1, Date.now() - 2000, () => { called = true; });
    assert.equal(called, true);
  });

  it('getAll 回傳計時器清單', () => {
    store.start('Q6', 30, Date.now(), () => {});
    const all = store.getAll();
    assert.ok(all.some(e => e.questionNumber === 'Q6'));
    store.cancelAll();
  });
});
