const SUB_LABEL_RE = /^[(（]\d+[)）]$/;

// T008: 展開合併儲存格
function expandMerges(values, merges) {
  const grid = values.map((row) => row.slice());
  for (const m of merges) {
    const { startRowIndex, endRowIndex, startColumnIndex, endColumnIndex } = m;
    const topLeft = (grid[startRowIndex] ?? [])[startColumnIndex] ?? '';
    for (let r = startRowIndex; r < endRowIndex; r++) {
      if (!grid[r]) grid[r] = [];
      for (let c = startColumnIndex; c < endColumnIndex; c++) {
        grid[r][c] = topLeft;
      }
    }
  }
  return grid;
}

// T009: 找表頭列與欄索引
function findHeaderRow(grid) {
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      if (String(row[c] ?? '').includes('題號')) {
        const qNumCol = c;
        let answerStartCol = -1;
        for (let ac = 0; ac < row.length; ac++) {
          if (String(row[ac] ?? '').includes('作答')) {
            answerStartCol = ac;
            break;
          }
        }
        if (answerStartCol === -1) {
          throw new Error('找不到作答欄，請確認學習單格式正確');
        }
        return { headerRow: r, qNumCol, answerStartCol };
      }
    }
  }
  throw new Error('找不到題號欄，請確認學習單格式正確');
}

// T010: 解析題目分組
function parseQuestions(grid, headerRow, qNumCol, answerStartCol) {
  const questionMap = new Map();
  const questionOrder = [];
  let currentQNum = null;

  for (let r = headerRow + 1; r < grid.length; r++) {
    const row = grid[r] ?? [];
    const qNumVal = String(row[qNumCol] ?? '').trim();
    const answerVal = String(row[answerStartCol] ?? '').trim();

    // 空白列：qNumCol 與作答範圍均空，跳過
    if (!qNumVal && !answerVal) {
      continue;
    }

    if (qNumVal) {
      currentQNum = qNumVal;
    }

    if (!currentQNum) continue;

    // 判斷是否為題組小題
    const isSubLabel = SUB_LABEL_RE.test(answerVal);

    let columnIndex;
    let subLabel;
    if (isSubLabel) {
      columnIndex = answerStartCol + 1;
      subLabel = answerVal;
    } else {
      columnIndex = answerStartCol;
      subLabel = '';
    }

    const cell = { rowIndex: r, columnIndex, subLabel };

    if (!questionMap.has(currentQNum)) {
      questionMap.set(currentQNum, { questionNumber: currentQNum, answerCells: [] });
      questionOrder.push(currentQNum);
    }
    questionMap.get(currentQNum).answerCells.push(cell);
  }

  const questions = questionOrder.map((qn) => questionMap.get(qn));
  if (questions.length === 0) {
    throw new Error('學習單中沒有任何題目');
  }
  return questions;
}

// T011: 主入口，sheetsClient 以參數注入
async function parseWorksheet({ spreadsheetId, sheetsClient }) {
  const { withRetry } = require('./sheetsService');

  const valuesRes = await withRetry(() =>
    sheetsClient.spreadsheets.values.get({
      spreadsheetId,
      range: 'A:Z',
    })
  );
  const values = (valuesRes.data.values ?? []).map((row) => row.map(String));

  const metaRes = await withRetry(() =>
    sheetsClient.spreadsheets.get({
      spreadsheetId,
      includeGridData: false,
    })
  );
  const sheet = (metaRes.data.sheets ?? [])[0] ?? {};
  const merges = (sheet.merges ?? []).map((m) => m.gridRange ?? m);

  const grid = expandMerges(values, merges);
  const { headerRow, qNumCol, answerStartCol } = findHeaderRow(grid);
  return parseQuestions(grid, headerRow, qNumCol, answerStartCol);
}

module.exports = { expandMerges, findHeaderRow, parseQuestions, parseWorksheet };
