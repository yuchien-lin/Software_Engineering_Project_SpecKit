process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { expandMerges, findHeaderRow, parseQuestions, parseWorksheet } = require('../src/services/worksheetParser');

// --- expandMerges ---

test('expandMerges: 題號跨多列時展開填值', () => {
  const values = [
    ['題號', '題目', '作答', '作答'],
    ['1', '第一題', '', ''],
    ['', '', '', ''],
  ];
  const merges = [{ startRowIndex: 1, endRowIndex: 3, startColumnIndex: 0, endColumnIndex: 1 }];
  const grid = expandMerges(values, merges);
  assert.strictEqual(grid[2][0], '1');
});

test('expandMerges: 表頭「作答」跨兩欄時展開填值', () => {
  const values = [
    ['題號', '題目', '作答', ''],
    ['1', '第一題', '', ''],
  ];
  const merges = [{ startRowIndex: 0, endRowIndex: 1, startColumnIndex: 2, endColumnIndex: 4 }];
  const grid = expandMerges(values, merges);
  assert.strictEqual(grid[0][3], '作答');
});

test('expandMerges: 無合併時原樣回傳', () => {
  const values = [['題號', '作答'], ['1', '']];
  const grid = expandMerges(values, []);
  assert.deepEqual(grid, [['題號', '作答'], ['1', '']]);
});

// --- findHeaderRow ---

test('findHeaderRow: 表頭不在第一列時仍能找到', () => {
  const grid = [
    [],
    ['第一單元'],
    ['題號', '題目', '作答', '作答'],
  ];
  const { headerRow, qNumCol, answerStartCol } = findHeaderRow(grid);
  assert.strictEqual(headerRow, 2);
  assert.strictEqual(qNumCol, 0);
  assert.strictEqual(answerStartCol, 2);
});

test('findHeaderRow: 找不到題號欄時拋出錯誤', () => {
  const grid = [['A', 'B', '作答']];
  assert.throws(() => findHeaderRow(grid), /找不到題號欄/);
});

test('findHeaderRow: 找不到作答欄時拋出錯誤', () => {
  const grid = [['題號', 'B', 'C']];
  assert.throws(() => findHeaderRow(grid), /找不到作答欄/);
});

// --- parseQuestions ---

function makeGrid() {
  // row0: blank, row1: title, row2: header, row3: blank, row4: Q1, row5: blank, row6: Q2 (1), row7: Q2 (2)
  return [
    [],
    ['第一單元'],
    ['題號', '題目', '作答', '作答'],
    [],
    ['1', '單題', '', ''],
    [],
    ['2', '題組', '(1)', ''],
    ['', '', '(2)', ''],
  ];
}

test('parseQuestions: 單題 answerCells 長度為 1，columnIndex === answerStartCol', () => {
  const grid = makeGrid();
  const qs = parseQuestions(grid, 2, 0, 2);
  const q1 = qs.find((q) => q.questionNumber === '1');
  assert.ok(q1);
  assert.strictEqual(q1.answerCells.length, 1);
  assert.strictEqual(q1.answerCells[0].columnIndex, 2);
  assert.strictEqual(q1.answerCells[0].subLabel, '');
});

test('parseQuestions: 題組 answerCells 長度等於小題數，columnIndex === answerStartCol+1', () => {
  const grid = makeGrid();
  const qs = parseQuestions(grid, 2, 0, 2);
  const q2 = qs.find((q) => q.questionNumber === '2');
  assert.ok(q2);
  assert.strictEqual(q2.answerCells.length, 2);
  assert.strictEqual(q2.answerCells[0].columnIndex, 3);
  assert.strictEqual(q2.answerCells[1].columnIndex, 3);
});

test('parseQuestions: 題組 subLabel 正確儲存', () => {
  const grid = makeGrid();
  const qs = parseQuestions(grid, 2, 0, 2);
  const q2 = qs.find((q) => q.questionNumber === '2');
  assert.strictEqual(q2.answerCells[0].subLabel, '(1)');
  assert.strictEqual(q2.answerCells[1].subLabel, '(2)');
});

test('parseQuestions: 半形 (1) 與全形（1）均識別為小題標記', () => {
  const grid = [
    ['題號', '題目', '作答', '作答'],
    ['1', '題組', '(1)', ''],
    ['', '', '（2）', ''],
  ];
  const qs = parseQuestions(grid, 0, 0, 2);
  assert.strictEqual(qs[0].answerCells.length, 2);
  assert.strictEqual(qs[0].answerCells[1].subLabel, '（2）');
});

test('parseQuestions: 前後有空白的標記 trim 後被識別', () => {
  const grid = [
    ['題號', '題目', '作答', '作答'],
    ['1', '題組', ' (1) ', ''],
  ];
  const qs = parseQuestions(grid, 0, 0, 2);
  assert.strictEqual(qs[0].answerCells[0].columnIndex, 3);
  assert.strictEqual(qs[0].answerCells[0].subLabel, '(1)');
});

test('parseQuestions: 空白分隔列不產生作答格', () => {
  const grid = [
    ['題號', '題目', '作答', '作答'],
    ['1', '第一題', '', ''],
    [],
    ['2', '第二題', '', ''],
  ];
  const qs = parseQuestions(grid, 0, 0, 2);
  assert.strictEqual(qs.length, 2);
  assert.strictEqual(qs[0].answerCells.length, 1);
});

test('parseQuestions: 列長度不一致時用 ?? "" 正確定位作答格', () => {
  // 單題列只到題目欄（作答格不在陣列中）
  const grid = [
    ['題號', '題目', '作答', '作答'],
    ['1', '第一題'], // 列截斷在索引 1
  ];
  const qs = parseQuestions(grid, 0, 0, 2);
  assert.strictEqual(qs[0].answerCells[0].columnIndex, 2);
});

test('parseQuestions: 相同題號重複出現多列但無小題標記時只計一題', () => {
  const grid = [
    ['題號', '題目', '作答', '作答'],
    ['1', '第一題', '', ''],
    ['1', '第一題b', '', ''],
  ];
  const qs = parseQuestions(grid, 0, 0, 2);
  const q1 = qs.filter((q) => q.questionNumber === '1');
  assert.strictEqual(q1.length, 1);
  assert.strictEqual(q1[0].answerCells.length, 2);
});

test('parseQuestions: 學習單無任何題目時拋出錯誤', () => {
  const grid = [
    ['題號', '題目', '作答', '作答'],
    [],
  ];
  assert.throws(() => parseQuestions(grid, 0, 0, 2), /沒有任何題目/);
});

// --- parseWorksheet ---

test('parseWorksheet: 以假 sheetsClient 解析含合併的學習單', async () => {
  const fakeValues = [
    [],
    ['第一單元'],
    ['題號', '題目', '作答', '作答'],
    [],
    ['1', '第一題', '', ''],
    [],
    ['2', '題組', '(1)', ''],
    ['', '', '(2)', ''],
  ];
  const fakeSheetsClient = {
    spreadsheets: {
      values: {
        get: async () => ({ data: { values: fakeValues } }),
      },
      get: async () => ({
        data: {
          sheets: [{
            merges: [
              { gridRange: { startRowIndex: 2, endRowIndex: 3, startColumnIndex: 2, endColumnIndex: 4 } },
            ],
          }],
        },
      }),
    },
  };
  const questions = await parseWorksheet({ spreadsheetId: 'fake-id', sheetsClient: fakeSheetsClient });
  assert.strictEqual(questions.length, 2);
  assert.strictEqual(questions[0].answerCells[0].columnIndex, 2);
  assert.strictEqual(questions[1].answerCells.length, 2);
});
