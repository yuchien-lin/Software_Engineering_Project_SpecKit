// 設定假環境變數（config.js 在 require 時驗證，但 store 不依賴 config）
process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const store = require('../src/store/questions');

function makeQuestions() {
  return [
    { questionNumber: '1', answerCells: [{ rowIndex: 4, columnIndex: 2, subLabel: '' }] },
    { questionNumber: '2', answerCells: [{ rowIndex: 6, columnIndex: 3, subLabel: '(1)' }, { rowIndex: 7, columnIndex: 3, subLabel: '(2)' }] },
  ];
}

test('setWorksheet 後 getAll 回傳正確題數', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.strictEqual(store.getAll().length, 2);
});

test('setWorksheet 後每題狀態預設為 CLOSED', () => {
  store.setWorksheet('sheet001', makeQuestions());
  for (const q of store.getAll()) {
    assert.strictEqual(q.status, 'CLOSED');
  }
});

test('get 存在的題號回傳題目', () => {
  store.setWorksheet('sheet001', makeQuestions());
  const q = store.get('1');
  assert.ok(q);
  assert.strictEqual(q.questionNumber, '1');
});

test('get 不存在的題號回傳 undefined', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.strictEqual(store.get('99'), undefined);
});

test('CLOSED → OPEN 轉換合法', () => {
  store.setWorksheet('sheet001', makeQuestions());
  const q = store.updateStatus('1', 'OPEN');
  assert.strictEqual(q.status, 'OPEN');
});

test('OPEN → FINISHED 轉換合法', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.updateStatus('1', 'OPEN');
  const q = store.updateStatus('1', 'FINISHED');
  assert.strictEqual(q.status, 'FINISHED');
});

test('FINISHED → OPEN 轉換拋出錯誤', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.updateStatus('1', 'OPEN');
  store.updateStatus('1', 'FINISHED');
  assert.throws(() => store.updateStatus('1', 'OPEN'), /已結束，無法重新開放/);
});

test('CLOSED → FINISHED 轉換拋出錯誤', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.throws(() => store.updateStatus('1', 'FINISHED'), /尚未開放，無法直接結束/);
});

test('hasOpenQuestion：有 OPEN 題目時回傳 true', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.updateStatus('1', 'OPEN');
  assert.strictEqual(store.hasOpenQuestion(), true);
});

test('hasOpenQuestion：無 OPEN 題目時回傳 false', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.strictEqual(store.hasOpenQuestion(), false);
});

test('clear 後 store 為空', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.clear();
  assert.strictEqual(store.getAll().length, 0);
  assert.strictEqual(store.getWorksheetId(), null);
});

test('isQuestionOpen：OPEN 題目回傳 true', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.updateStatus('1', 'OPEN');
  assert.strictEqual(store.isQuestionOpen('1'), true);
});

test('isQuestionOpen：CLOSED 題目回傳 false', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.strictEqual(store.isQuestionOpen('1'), false);
});

test('isQuestionOpen：FINISHED 題目回傳 false', () => {
  store.setWorksheet('sheet001', makeQuestions());
  store.updateStatus('1', 'OPEN');
  store.updateStatus('1', 'FINISHED');
  assert.strictEqual(store.isQuestionOpen('1'), false);
});

test('isQuestionOpen：不存在的題號回傳 false', () => {
  store.setWorksheet('sheet001', makeQuestions());
  assert.strictEqual(store.isQuestionOpen('99'), false);
});
