const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateStudentId, validateGroup } = require('../src/services/inputValidator');

// --- validateStudentId ---

test('validateStudentId 正常案例：非空白學號 → ok', () => {
  assert.deepEqual(validateStudentId('A1234567'), { ok: true });
});

test('validateStudentId 恰好 10 字 → ok（邊界值）', () => {
  assert.deepEqual(validateStudentId('A123456789'), { ok: true }); // 10 個字元
});

test('validateStudentId 邊界案例：空白字串 → 請輸入學號', () => {
  assert.deepEqual(validateStudentId(''), { ok: false, error: '請輸入學號' });
});

test('validateStudentId 邊界案例：只有空白字元 → 請輸入學號', () => {
  assert.deepEqual(validateStudentId('   '), { ok: false, error: '請輸入學號' });
});

test('validateStudentId 邊界案例：11 字 → 學號長度不可超過 10 個字', () => {
  assert.deepEqual(validateStudentId('A1234567890'), { ok: false, error: '學號長度不可超過 10 個字' }); // 11 個字元
});

// --- validateGroup ---

test('validateGroup 正常案例：1 → ok', () => {
  assert.deepEqual(validateGroup(1), { ok: true });
});

test('validateGroup 正常案例：大正整數 → ok', () => {
  assert.deepEqual(validateGroup(99), { ok: true });
});

test('validateGroup 邊界案例：0 → 組別必須為正整數', () => {
  assert.deepEqual(validateGroup(0), { ok: false, error: '組別必須為正整數' });
});

test('validateGroup 邊界案例：-1 → 組別必須為正整數', () => {
  assert.deepEqual(validateGroup(-1), { ok: false, error: '組別必須為正整數' });
});

test('validateGroup 邊界案例："abc" → 組別必須為正整數', () => {
  assert.deepEqual(validateGroup('abc'), { ok: false, error: '組別必須為正整數' });
});

test('validateGroup 邊界案例：1.5（非整數）→ 組別必須為正整數', () => {
  assert.deepEqual(validateGroup(1.5), { ok: false, error: '組別必須為正整數' });
});
