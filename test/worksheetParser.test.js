process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

// T028 整合測試：在 server 載入前替換 sheetsService
const sheetsServicePath = require.resolve('../src/services/sheetsService');
let _t028Client = null;
require.cache[sheetsServicePath] = {
  id: sheetsServicePath, filename: sheetsServicePath, loaded: true,
  exports: {
    createDriveClient: () => ({}),
    createSheetsClient: () => _t028Client,
    createSheetsWriteClient: () => ({}),
    listWorksheets: async () => [],
    withRetry: async (fn) => fn(),
  },
};

const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const { expandMerges, findHeaderRow, parseQuestions, parseWorksheet,
        findPlaceholders, parseByPlaceholders } = require('../src/services/worksheetParser');
const { httpServer } = require('../src/server');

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

// ─── findPlaceholders（T018）─────────────────────────────────────────────────

describe('findPlaceholders', () => {
  test('找到 q1、q2 → 回傳含兩個 key 的 Map', () => {
    const values = [['q1', 'q2']];
    const map = findPlaceholders(values);
    assert.strictEqual(map.size, 2);
    assert.ok(map.has('q1'));
    assert.ok(map.has('q2'));
  });

  test('找到 q1-1、q1-2 → 題號 1，兩個小題', () => {
    const values = [['q1-1', 'q1-2']];
    const map = findPlaceholders(values);
    assert.strictEqual(map.size, 2);
    assert.ok(map.has('q1-1'));
    assert.ok(map.has('q1-2'));
  });

  test('q1 出現兩次 → throw 含「佔位符 [q1] 重複出現」', () => {
    const values = [['q1', 'q1']];
    assert.throws(() => findPlaceholders(values), /佔位符 \[q1\] 重複出現/);
  });

  test('q1 與 q1-1 同時存在 → throw 含「第 1 題同時有單題」', () => {
    const values = [['q1', 'q1-1']];
    assert.throws(() => findPlaceholders(values), /第 1 題同時有單題/);
  });

  test('無佔位符 → 回傳空 Map', () => {
    const values = [['題號', '作答']];
    const map = findPlaceholders(values);
    assert.strictEqual(map.size, 0);
  });

  test('大小寫混用（Q1）→ 與 q1 視為相同', () => {
    const values = [['Q1']];
    const map = findPlaceholders(values);
    assert.ok(map.has('q1'));
  });

  test('前後有空白（" q1 "）→ 去除空白後正常識別', () => {
    const values = [[' q1 ']];
    const map = findPlaceholders(values);
    assert.ok(map.has('q1'));
  });
});

// ─── parseByPlaceholders（T019）──────────────────────────────────────────────

describe('parseByPlaceholders', () => {
  test('單題輸出格式（questionNumber:"1"、subLabel:""）', () => {
    const map = new Map([['q1', { rowIndex: 2, columnIndex: 3 }]]);
    const qs = parseByPlaceholders(map);
    assert.strictEqual(qs.length, 1);
    assert.strictEqual(qs[0].questionNumber, '1');
    assert.strictEqual(qs[0].answerCells[0].subLabel, '');
    assert.strictEqual(qs[0].answerCells[0].rowIndex, 2);
    assert.strictEqual(qs[0].answerCells[0].columnIndex, 3);
  });

  test('題組輸出格式（subLabel:"(1)"）', () => {
    const map = new Map([
      ['q2-1', { rowIndex: 1, columnIndex: 1 }],
      ['q2-2', { rowIndex: 2, columnIndex: 1 }],
    ]);
    const qs = parseByPlaceholders(map);
    assert.strictEqual(qs[0].questionNumber, '2');
    assert.strictEqual(qs[0].answerCells[0].subLabel, '(1)');
    assert.strictEqual(qs[0].answerCells[1].subLabel, '(2)');
  });

  test('題號數字排序（q10 在 q9 之後）', () => {
    const map = new Map([
      ['q10', { rowIndex: 0, columnIndex: 0 }],
      ['q2', { rowIndex: 1, columnIndex: 0 }],
      ['q9', { rowIndex: 2, columnIndex: 0 }],
    ]);
    const qs = parseByPlaceholders(map);
    assert.deepEqual(qs.map(q => q.questionNumber), ['2', '9', '10']);
  });

  test('小題號數字排序（q1-10 在 q1-2 之後）', () => {
    const map = new Map([
      ['q1-10', { rowIndex: 0, columnIndex: 0 }],
      ['q1-2', { rowIndex: 1, columnIndex: 0 }],
    ]);
    const qs = parseByPlaceholders(map);
    const labels = qs[0].answerCells.map(c => c.subLabel);
    assert.deepEqual(labels, ['(2)', '(10)']);
  });
});

// ─── parseWorksheet 佔位符整合（T027）────────────────────────────────────────

describe('parseWorksheet 佔位符情境', () => {
  function makeFakeClient(values, merges = []) {
    return {
      spreadsheets: {
        values: { get: async () => ({ data: { values } }) },
        get: async () => ({ data: { sheets: [{ merges }] } }),
      },
    };
  }

  test('有佔位符時回傳佔位符解析結果、不走表頭路徑', async () => {
    const values = [['q1', 'q2']];
    const qs = await parseWorksheet({ spreadsheetId: 'x', sheetsClient: makeFakeClient(values) });
    assert.strictEqual(qs.length, 2);
    assert.strictEqual(qs[0].questionNumber, '1');
    assert.strictEqual(qs[1].questionNumber, '2');
  });

  test('沒有佔位符時結果與表頭模式相同', async () => {
    const values = [
      ['題號', '作答'],
      ['1', ''],
    ];
    const qs = await parseWorksheet({ spreadsheetId: 'x', sheetsClient: makeFakeClient(values) });
    assert.strictEqual(qs.length, 1);
    assert.strictEqual(qs[0].questionNumber, '1');
  });

  test('儲存格含有其他字元（「請回答 q1」）不算佔位符', async () => {
    const values = [
      ['請回答 q1', ''],
      ['題號', '作答'],
      ['1', ''],
    ];
    const qs = await parseWorksheet({ spreadsheetId: 'x', sheetsClient: makeFakeClient(values) });
    assert.strictEqual(qs[0].questionNumber, '1');
    assert.strictEqual(qs[0].answerCells[0].subLabel, '');
  });

  test('合併範圍左上角有 q1（其餘為空）只算一次佔位符', async () => {
    const values = [['q1', '']];
    const merges = [{ startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: 2 }];
    const qs = await parseWorksheet({ spreadsheetId: 'x', sheetsClient: makeFakeClient(values, merges) });
    assert.strictEqual(qs.length, 1);
    assert.strictEqual(qs[0].questionNumber, '1');
  });
});

// ─── 匯入 API 佔位符重複（T028）──────────────────────────────────────────────

describe('POST /api/teacher/import 佔位符重複', () => {
  let port;
  let teacherCookie;

  function request(opts, body) {
    return new Promise((resolve, reject) => {
      const req = http.request(opts, (res) => {
        let data = '';
        res.on('data', chunk => { data += chunk; });
        res.on('end', () => {
          let parsed;
          try { parsed = JSON.parse(data); } catch { parsed = null; }
          resolve({ status: res.statusCode, data: parsed, headers: res.headers });
        });
      });
      req.on('error', reject);
      if (body) req.write(body);
      req.end();
    });
  }

  before(async () => {
    await new Promise((resolve) => {
      httpServer.listen(0, () => {
        port = httpServer.address().port;
        resolve();
      });
    });
    const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
    const { headers } = await request({
      hostname: 'localhost', port,
      path: '/api/teacher/login', method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    }, payload);
    teacherCookie = (headers['set-cookie'] || [])[0] || '';
  });

  after(() => { httpServer.close(); });

  test('spreadsheets.values.get 回傳含兩個 q1 的 values → 422 含「佔位符 [q1] 重複出現」', async () => {
    _t028Client = {
      spreadsheets: {
        values: {
          get: async () => ({
            data: {
              values: [
                ['q1', 'some text'],
                ['other', 'q1'],
              ],
            },
          }),
        },
        get: async () => ({ data: { sheets: [{}] } }),
      },
    };

    const payload = JSON.stringify({ spreadsheetId: 'fake-dup-sheet' });
    const res = await request({
      hostname: 'localhost', port,
      path: '/api/teacher/import', method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        Cookie: teacherCookie,
      },
    }, payload);

    assert.strictEqual(res.status, 422);
    assert.ok(res.data.error.includes('佔位符 [q1] 重複出現'),
      `expected error to contain '佔位符 [q1] 重複出現', got: ${res.data.error}`);
  });
});
