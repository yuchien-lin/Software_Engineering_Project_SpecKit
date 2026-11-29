'use strict';
const { describe, it, before, afterEach, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

function freshModules() {
  ['../src/store/groupScore', '../src/store/students', '../src/store/questions',
   '../src/store/ranking', '../src/store/rejections', '../src/store/answers'].forEach(m => {
    try { delete require.cache[require.resolve(m)]; } catch (_) {}
  });
  return {
    groupScore: require('../src/store/groupScore'),
    studentsStore: require('../src/store/students'),
    questionsStore: require('../src/store/questions'),
    rankingModule: require('../src/store/ranking'),
    rejectionsStore: require('../src/store/rejections'),
    answersStore: require('../src/store/answers'),
  };
}

describe('groupScoreStore', () => {
  let mods;
  before(() => { mods = freshModules(); });
  afterEach(() => { mods.groupScore.clear(); });

  it('getAll 初始回傳空陣列', () => {
    assert.deepEqual(mods.groupScore.getAll(), []);
  });

  it('clear 清除計分', () => {
    mods.groupScore.clear();
    assert.deepEqual(mods.groupScore.getAll(), []);
  });

  it('recompute 以 rankingStore.getFinalFirst 計分', () => {
    const fakeRanking = {
      getFinalFirst: (qn) => {
        if (qn === 'Q1') return { group: 1, studentId: 's1', serialNumber: 1 };
        if (qn === 'Q2') return { group: 2, studentId: 's2', serialNumber: 2 };
        return null;
      },
    };
    const fakeRejections = { isRejected: () => false };
    mods.groupScore.recompute(fakeRanking, fakeRejections);
    const scores = mods.groupScore.getAll();
    assert.ok(Array.isArray(scores));
  });
});

describe('groupScore 駁回整合', () => {
  let m;
  beforeEach(() => {
    m = freshModules();
    m.answersStore.clear();
    m.questionsStore.setWorksheet('', []);
    m.rejectionsStore.clear();
    m.rankingModule.clear();
    m.groupScore.clear();
  });

  function setupFinishedQuestion() {
    // 匯入一道題
    m.questionsStore.setWorksheet('ws1', [{ questionNumber: 'Q1', answerCells: [{ subLabel: '', text: '答' }] }]);
    // 儲存兩筆答案，組別不同
    const a1 = { questionNumber: 'Q1', serialNumber: 1, studentId: 'S01', group: 1,
      adjudicatedAt: 1_000_000n, receivedAtHr: 1_000_000n, isDuplicate: false,
      content: { entries: [{ text: 'A' }] }, delayMs: 0 };
    const a2 = { questionNumber: 'Q1', serialNumber: 2, studentId: 'S02', group: 2,
      adjudicatedAt: 2_000_000n, receivedAtHr: 2_000_000n, isDuplicate: false,
      content: { entries: [{ text: 'B' }] }, delayMs: 0 };
    m.answersStore.save(a1);
    m.answersStore.save(a2);
    // 設為 FINISHED 並 finalizeRanking
    m.questionsStore.updateStatus('Q1', 'OPEN');
    m.questionsStore.updateStatus('Q1', 'FINISHED');
    m.rankingModule.finalizeRanking('Q1');
  }

  it('駁回後 groupScore.getAll() 的分數改變', () => {
    setupFinishedQuestion();
    m.groupScore.recompute(m.rankingModule, m.rejectionsStore);
    const before = m.groupScore.getAll().find(s => s.group === 1);
    assert.equal(before && before.score, 1, '駁回前組別 1 應得 1 分');

    m.rejectionsStore.reject('Q1', 1);
    m.groupScore.recompute(m.rankingModule, m.rejectionsStore);
    const scoreG1After = (m.groupScore.getAll().find(s => s.group === 1) || { score: 0 }).score;
    assert.equal(scoreG1After, 0, '駁回後組別 1 應得 0 分');
    const after2 = m.groupScore.getAll().find(s => s.group === 2);
    assert.equal(after2 && after2.score, 1, '駁回後組別 2 應遞補得 1 分');
  });

  it('取消駁回後分數恢復', () => {
    setupFinishedQuestion();
    m.rejectionsStore.reject('Q1', 1);
    m.groupScore.recompute(m.rankingModule, m.rejectionsStore);
    const scoreG1Mid = (m.groupScore.getAll().find(s => s.group === 1) || { score: 0 }).score;
    assert.equal(scoreG1Mid, 0, '取消前組別 1 應得 0 分');

    m.rejectionsStore.restore('Q1', 1);
    m.groupScore.recompute(m.rankingModule, m.rejectionsStore);
    const restored = m.groupScore.getAll().find(s => s.group === 1);
    assert.equal(restored && restored.score, 1, '取消駁回後組別 1 應恢復 1 分');
  });
});
