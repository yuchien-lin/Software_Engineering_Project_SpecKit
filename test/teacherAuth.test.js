// 在載入任何模組前設定測試用環境變數
process.env.TEACHER_ACCOUNT = 'teacher';
process.env.TEACHER_PASSWORD = 'password123';
process.env.SESSION_SECRET = 'testsecret';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyTeacher } = require('../src/services/teacherAuth');

test('verifyTeacher 正常案例：正確帳號與密碼 → true', () => {
  assert.strictEqual(verifyTeacher('teacher', 'password123'), true);
});

test('verifyTeacher 邊界案例：帳號正確但密碼錯誤 → false', () => {
  assert.strictEqual(verifyTeacher('teacher', 'wrongpass'), false);
});

test('verifyTeacher 帳號錯誤 → false', () => {
  assert.strictEqual(verifyTeacher('wronguser', 'password123'), false);
});

test('verifyTeacher 帳號為空字串 → false，不拋出例外', () => {
  assert.doesNotThrow(() => verifyTeacher('', 'password123'));
  assert.strictEqual(verifyTeacher('', 'password123'), false);
});

test('verifyTeacher 密碼為空字串 → false，不拋出例外', () => {
  assert.doesNotThrow(() => verifyTeacher('teacher', ''));
  assert.strictEqual(verifyTeacher('teacher', ''), false);
});
