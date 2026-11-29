const SUB_LABEL_RE = /^[(（]\d+[)）]$/;
const PLACEHOLDER_RE = /^q(\d+)(?:-(\d+))?$/i;

// T015: 掃描原始 values（未 expandMerges）找佔位符
function findPlaceholders(values) {
  const map = new Map();
  for (let r = 0; r < values.length; r++) {
    const row = values[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const val = String(row[c] ?? '').trim();
      const m = PLACEHOLDER_RE.exec(val);
      if (!m) continue;
      const key = val.toLowerCase();
      const qNum = m[1];
      const subNum = m[2];

      if (map.has(key)) {
        throw new Error(`學習單格式錯誤：佔位符 [${key}] 重複出現`);
      }
      if (subNum) {
        if (map.has(`q${qNum}`)) {
          throw new Error(`學習單格式錯誤：第 ${qNum} 題同時有單題（q${qNum}）與小題（q${qNum}-1）佔位符`);
        }
      } else {
        for (const existingKey of map.keys()) {
          const em = PLACEHOLDER_RE.exec(existingKey);
          if (em && em[1] === qNum && em[2]) {
            throw new Error(`學習單格式錯誤：第 ${qNum} 題同時有單題（q${qNum}）與小題（q${qNum}-1）佔位符`);
          }
        }
      }
      map.set(key, { rowIndex: r, columnIndex: c });
    }
  }
  return map;
}

// T016: 依佔位符產生 Question[]
function parseByPlaceholders(placeholders) {
  const questionMap = new Map();
  for (const [key, { rowIndex, columnIndex }] of placeholders) {
    const m = PLACEHOLDER_RE.exec(key);
    if (!m) continue;
    const qNum = m[1];
    const subNum = m[2];
    const subLabel = subNum ? `(${subNum})` : '';
    if (!questionMap.has(qNum)) {
      questionMap.set(qNum, { questionNumber: qNum, answerCells: [] });
    }
    questionMap.get(qNum).answerCells.push({ rowIndex, columnIndex, subLabel });
  }
  const sorted = Array.from(questionMap.values()).sort((a, b) => Number(a.questionNumber) - Number(b.questionNumber));
  for (const q of sorted) {
    q.answerCells.sort((a, b) => {
      const aNum = a.subLabel ? parseInt(a.subLabel.replace(/\D/g, ''), 10) : 0;
      const bNum = b.subLabel ? parseInt(b.subLabel.replace(/\D/g, ''), 10) : 0;
      return aNum - bNum;
    });
  }
  return sorted;
}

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

  const placeholders = findPlaceholders(values);
  if (placeholders.size > 0) {
    return parseByPlaceholders(placeholders);
  }

  const grid = expandMerges(values, merges);
  const { headerRow, qNumCol, answerStartCol } = findHeaderRow(grid);
  return parseQuestions(grid, headerRow, qNumCol, answerStartCol);
}

module.exports = { expandMerges, findHeaderRow, parseQuestions, parseWorksheet, findPlaceholders, parseByPlaceholders };
