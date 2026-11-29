const { describe, it, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

let activityPhase;

beforeEach(() => {
  // 重新載入模組以重置狀態
  delete require.cache[require.resolve('../src/store/activityPhase')];
  activityPhase = require('../src/store/activityPhase');
});

describe('activityPhase', () => {
  it('初始 isSettling() 為 false', () => {
    assert.strictEqual(activityPhase.isSettling(), false);
  });

  it('setSettling(true) 後 isSettling() 為 true', () => {
    activityPhase.setSettling(true);
    assert.strictEqual(activityPhase.isSettling(), true);
  });

  it('setSettling(false) 後 isSettling() 為 false', () => {
    activityPhase.setSettling(true);
    activityPhase.setSettling(false);
    assert.strictEqual(activityPhase.isSettling(), false);
  });

  it('markPublished 後 getPublished 包含該題號', () => {
    activityPhase.markPublished(['1', '2']);
    const published = activityPhase.getPublished();
    assert.ok(published.includes('1'));
    assert.ok(published.includes('2'));
  });

  it('markPublished 重複呼叫冪等性：同一題號不重複', () => {
    activityPhase.markPublished(['1']);
    activityPhase.markPublished(['1', '2']);
    const published = activityPhase.getPublished();
    assert.strictEqual(published.filter(q => q === '1').length, 1);
    assert.strictEqual(published.length, 2);
  });

  it('_published 只增不減：markPublished 不會移除既有題號', () => {
    activityPhase.markPublished(['1', '2']);
    activityPhase.markPublished(['3']);
    const published = activityPhase.getPublished();
    assert.ok(published.includes('1'));
    assert.ok(published.includes('2'));
    assert.ok(published.includes('3'));
  });

  it('reset() 後 isSettling 為 false 且 getPublished 為空', () => {
    activityPhase.setSettling(true);
    activityPhase.markPublished(['1']);
    activityPhase.reset();
    assert.strictEqual(activityPhase.isSettling(), false);
    assert.strictEqual(activityPhase.getPublished().length, 0);
  });
});
