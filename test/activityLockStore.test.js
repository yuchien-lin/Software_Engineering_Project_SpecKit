'use strict';
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

function freshModule() {
  delete require.cache[require.resolve('../src/store/activityLock')];
  return require('../src/store/activityLock');
}

describe('activityLockStore', () => {
  let store;
  before(() => { store = freshModule(); });

  it('初始狀態 isLocked() 回 false', () => {
    assert.equal(store.isLocked(), false);
  });

  it('lock() 後 isLocked() 回 true', () => {
    store.lock();
    assert.equal(store.isLocked(), true);
  });

  it('unlock() 後 isLocked() 回 false', () => {
    store.unlock();
    assert.equal(store.isLocked(), false);
  });
});
