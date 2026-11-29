'use strict';
const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

function freshModule() {
  delete require.cache[require.resolve('../src/store/fairness')];
  return require('../src/store/fairness');
}

describe('fairnessStore', () => {
  let store;
  before(() => { store = freshModule(); });

  it('預設 enabled=false', () => {
    assert.equal(store.isEnabled(), false);
  });

  it('預設 delayPerWinSec=1', () => {
    assert.equal(store.getDelayPerWinSec(), 1);
  });

  it('setEnabled(true) 後 isEnabled() 回 true', () => {
    store.setEnabled(true);
    assert.equal(store.isEnabled(), true);
  });

  it('setDelayPerWinSec(5) 後 getDelayPerWinSec() 回 5', () => {
    store.setDelayPerWinSec(5);
    assert.equal(store.getDelayPerWinSec(), 5);
  });

  it('setDelayPerWinSec(0) 合法', () => {
    store.setDelayPerWinSec(0);
    assert.equal(store.getDelayPerWinSec(), 0);
  });

  it('setDelayPerWinSec(10) 合法', () => {
    store.setDelayPerWinSec(10);
    assert.equal(store.getDelayPerWinSec(), 10);
  });

  it('setDelayPerWinSec(11) 拋出錯誤', () => {
    assert.throws(() => store.setDelayPerWinSec(11));
  });

  it('setDelayPerWinSec(-1) 拋出錯誤', () => {
    assert.throws(() => store.setDelayPerWinSec(-1));
  });
});
