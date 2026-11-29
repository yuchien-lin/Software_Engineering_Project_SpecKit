'use strict';
const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/fairness', '../src/services/fairnessService'].forEach(m => {
    delete require.cache[require.resolve(m)];
  });
  const fairnessStore = require('../src/store/fairness');
  const fairnessService = require('../src/services/fairnessService');
  return { fairnessStore, fairnessService };
}

function makeRankingStore(firstMap) {
  return { getFinalFirst: (qn) => firstMap[qn] || null };
}

function makeQuestionsStore(questions) {
  return { getAll: () => questions };
}

describe('fairnessService.calcDelayMs', () => {
  let fairnessStore, fairnessService;

  beforeEach(() => {
    ({ fairnessStore, fairnessService } = freshModules());
  });

  it('公平搶答關閉時 delayMs=0', () => {
    fairnessStore.setEnabled(false);
    const qs = makeQuestionsStore([{ questionNumber: 'Q1', status: 'FINISHED' }]);
    const rs = makeRankingStore({ Q1: { group: 1 } });
    assert.equal(fairnessService.calcDelayMs(1, qs, rs), 0);
  });

  it('該組無勝題時 delayMs=0', () => {
    fairnessStore.setEnabled(true);
    fairnessStore.setDelayPerWinSec(2);
    const qs = makeQuestionsStore([{ questionNumber: 'Q1', status: 'FINISHED' }]);
    const rs = makeRankingStore({ Q1: { group: 2 } });
    assert.equal(fairnessService.calcDelayMs(1, qs, rs), 0);
  });

  it('該組有 2 勝 delayPerWinSec=3 時 delayMs=6000', () => {
    fairnessStore.setEnabled(true);
    fairnessStore.setDelayPerWinSec(3);
    const qs = makeQuestionsStore([
      { questionNumber: 'Q1', status: 'FINISHED' },
      { questionNumber: 'Q2', status: 'FINISHED' },
    ]);
    const rs = makeRankingStore({ Q1: { group: 1 }, Q2: { group: 1 } });
    assert.equal(fairnessService.calcDelayMs(1, qs, rs), 6000);
  });

  it('未停止的題目不計入勝場', () => {
    fairnessStore.setEnabled(true);
    fairnessStore.setDelayPerWinSec(5);
    const qs = makeQuestionsStore([
      { questionNumber: 'Q1', status: 'OPEN' },
      { questionNumber: 'Q2', status: 'FINISHED' },
    ]);
    const rs = makeRankingStore({ Q1: { group: 1 }, Q2: { group: 1 } });
    assert.equal(fairnessService.calcDelayMs(1, qs, rs), 5000);
  });
});
