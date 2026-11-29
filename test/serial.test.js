const { describe, it, before, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

const serial = require('../src/store/serial');

describe('serial', () => {
  beforeEach(() => {
    serial.reset();
  });

  it('連續呼叫 100 次回傳 1–100（無跳號）', () => {
    const results = [];
    for (let i = 0; i < 100; i++) {
      results.push(serial.next());
    }
    for (let i = 0; i < 100; i++) {
      assert.equal(results[i], i + 1);
    }
  });

  it('每個值唯一', () => {
    const results = [];
    for (let i = 0; i < 100; i++) {
      results.push(serial.next());
    }
    const unique = new Set(results);
    assert.equal(unique.size, 100);
  });

  it('reset() 後 next() 回傳 1', () => {
    serial.next();
    serial.next();
    serial.reset();
    assert.equal(serial.next(), 1);
  });
});
