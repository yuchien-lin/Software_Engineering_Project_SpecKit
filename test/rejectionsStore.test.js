'use strict';
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

function freshModule() {
  delete require.cache[require.resolve('../src/store/rejections')];
  return require('../src/store/rejections');
}

describe('rejectionsStore', () => {
  let store;
  before(() => { store = freshModule(); });

  it('初始狀態無任何駁回', () => {
    assert.equal(store.isRejected('Q1', 1), false);
  });

  it('reject 後 isRejected 回 true', () => {
    store.reject('Q1', 1);
    assert.equal(store.isRejected('Q1', 1), true);
  });

  it('restore 後 isRejected 回 false', () => {
    store.restore('Q1', 1);
    assert.equal(store.isRejected('Q1', 1), false);
  });

  it('getRejected 回傳該題駁回集合', () => {
    store.reject('Q2', 5);
    store.reject('Q2', 7);
    const set = store.getRejected('Q2');
    assert.equal(set.has(5), true);
    assert.equal(set.has(7), true);
    assert.equal(set.size, 2);
  });

  it('clear 清除所有駁回', () => {
    store.clear();
    assert.equal(store.isRejected('Q1', 1), false);
    assert.equal(store.isRejected('Q2', 5), false);
  });
});
