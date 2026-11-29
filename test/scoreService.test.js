'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/groupScore', '../src/store/ranking', '../src/store/rejections',
   '../src/store/activityPhase', '../src/services/scoreService'].forEach(m => {
    try { delete require.cache[require.resolve(m)]; } catch (_) {}
  });
  const groupScore = require('../src/store/groupScore');
  const scoreService = require('../src/services/scoreService');
  return { groupScore, scoreService };
}

describe('scoreService.recompute', () => {
  let mods;
  beforeEach(() => { mods = freshModules(); });

  it('io=null 時不拋出錯誤', () => {
    assert.doesNotThrow(() => mods.scoreService.recompute(null));
  });

  it('呼叫後 groupScore.getAll() 回傳陣列', () => {
    mods.scoreService.recompute(null);
    const scores = mods.groupScore.getAll();
    assert.ok(Array.isArray(scores));
  });

  it('io 有 to().emit 時呼叫 score:update', () => {
    let emitted = null;
    const io = {
      to: () => ({ emit: (event, data) => { emitted = { event, data }; } }),
      emit: () => {},
    };
    mods.scoreService.recompute(io);
    assert.equal(emitted && emitted.event, 'score:update');
  });
});
