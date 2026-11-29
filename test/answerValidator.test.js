const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { validate } = require('../src/services/answerValidator');

describe('answerValidator', () => {
  it('空白 text 被拒絕', () => {
    const result = validate([{ text: '' }]);
    assert.equal(result.ok, false);
  });

  it('全空白字元被拒絕', () => {
    const result = validate([{ text: '   ' }]);
    assert.equal(result.ok, false);
  });

  it('300 個 Unicode code point 通過', () => {
    const text = '一'.repeat(300);
    assert.equal([...text].length, 300);
    const result = validate([{ text }]);
    assert.equal(result.ok, true);
  });

  it('301 個 Unicode code point 被拒絕', () => {
    const text = '一'.repeat(301);
    const result = validate([{ text }]);
    assert.equal(result.ok, false);
  });

  it('中文字每個算 1（code point）', () => {
    assert.equal([...'一二三'].length, 3);
  });

  it('正常英文答案通過', () => {
    const result = validate([{ text: 'hello' }]);
    assert.equal(result.ok, true);
  });

  it('多個 entries 均需通過', () => {
    const result = validate([{ text: 'ok' }, { text: '' }]);
    assert.equal(result.ok, false);
  });
});
