// 在載入任何模組前設定測試用環境變數
process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SESSION_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { verifyTeacher } = require('../src/services/teacherAuth');

test('verifyTeacher 正常案例：正確帳號與密碼 → true', () => {
  assert.strictEqual(verifyTeacher('TEST_ACCOUNT', 'TEST_PASSWORD'), true);
});

test('verifyTeacher 邊界案例：帳號正確但密碼錯誤 → false', () => {
  assert.strictEqual(verifyTeacher('TEST_ACCOUNT', 'WRONG_PASSWORD'), false);
});

test('verifyTeacher 帳號錯誤 → false', () => {
  assert.strictEqual(verifyTeacher('WRONG_ACCOUNT', 'TEST_PASSWORD'), false);
});

test('verifyTeacher 帳號為空字串 → false，不拋出例外', () => {
  assert.doesNotThrow(() => verifyTeacher('', 'TEST_PASSWORD'));
  assert.strictEqual(verifyTeacher('', 'TEST_PASSWORD'), false);
});

test('verifyTeacher 密碼為空字串 → false，不拋出例外', () => {
  assert.doesNotThrow(() => verifyTeacher('TEST_ACCOUNT', ''));
  assert.strictEqual(verifyTeacher('TEST_ACCOUNT', ''), false);
});
