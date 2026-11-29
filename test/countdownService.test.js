'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/countdown', '../src/services/countdownService'].forEach(m => {
    delete require.cache[require.resolve(m)];
  });
  const countdownStore = require('../src/store/countdown');
  const countdownService = require('../src/services/countdownService');
  return { countdownStore, countdownService };
}

describe('countdownService', () => {
  let mods;
  beforeEach(() => { mods = freshModules(); });

  it('startFor(qn, null) 不建立計時器', () => {
    mods.countdownService.startFor('Q1', null, null);
    assert.equal(mods.countdownStore.getRemaining('Q1'), null);
  });

  it('startFor(qn, 60) 建立計時器並回傳 startedAtMs', () => {
    const result = mods.countdownService.startFor('Q1', 60, null);
    assert.ok(typeof result === 'number' && result > 0);
    mods.countdownStore.cancelAll();
  });

  it('cancelFor 取消指定計時器', () => {
    mods.countdownService.startFor('Q2', 60, null);
    mods.countdownService.cancelFor('Q2');
    assert.equal(mods.countdownStore.getRemaining('Q2'), null);
  });

  it('cancelAll 取消所有計時器', () => {
    mods.countdownService.startFor('Q3', 60, null);
    mods.countdownService.startFor('Q4', 60, null);
    mods.countdownService.cancelAll();
    assert.equal(mods.countdownStore.getRemaining('Q3'), null);
    assert.equal(mods.countdownStore.getRemaining('Q4'), null);
  });
});
