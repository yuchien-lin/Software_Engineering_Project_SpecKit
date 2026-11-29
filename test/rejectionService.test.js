'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/rejections', '../src/store/groupScore', '../src/store/ranking',
   '../src/services/scoreService', '../src/services/rejectionService'].forEach(m => {
    try { delete require.cache[require.resolve(m)]; } catch (_) {}
  });
  const rejectionsStore = require('../src/store/rejections');
  const rejectionService = require('../src/services/rejectionService');
  return { rejectionsStore, rejectionService };
}

describe('rejectionService', () => {
  let mods;
  beforeEach(() => { mods = freshModules(); });

  it('reject 後 isRejected 為 true', () => {
    mods.rejectionService.reject('Q1', 1, null);
    assert.equal(mods.rejectionsStore.isRejected('Q1', 1), true);
  });

  it('restore 後 isRejected 為 false', () => {
    mods.rejectionService.reject('Q1', 2, null);
    mods.rejectionService.restore('Q1', 2, null);
    assert.equal(mods.rejectionsStore.isRejected('Q1', 2), false);
  });
});
