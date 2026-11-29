const { withRetry } = require('./sheetsService');
const questionsStore = require('../store/questions');
const rankingStore = require('../store/ranking');

function toCellNotation(rowIndex, columnIndex) {
  let col = '';
  let n = columnIndex + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return `${col}${rowIndex + 1}`;
}

function buildPayload(publishedQns) {
  const entries = [];
  let writtenCount = 0;

  for (const qn of publishedQns) {
    const question = questionsStore.get(qn);
    if (!question) continue;
    const firstAnswer = rankingStore.getFinalFirst(qn);
    if (!firstAnswer) continue;

    const answerEntries = firstAnswer.content?.entries ?? [];
    const thisEntries = [];
    const firstCell = question.answerCells[0];
    const { studentId, group } = firstAnswer;
    const prefix = group ? `【${studentId}_${group}】：` : `【${studentId}】：`;

    for (const answerEntry of answerEntries) {
      const cell = question.answerCells.find(c => c.subLabel === answerEntry.subLabel);
      if (!cell) continue;
      const text = cell === firstCell
        ? `${prefix}${answerEntry.text}`
        : answerEntry.text;
      thisEntries.push({
        range: toCellNotation(cell.rowIndex, cell.columnIndex),
        values: [[text]],
      });
    }

    if (thisEntries.length > 0) {
      entries.push(...thisEntries);
      writtenCount += 1;
    }
  }

  return { entries, writtenCount };
}

async function execute(spreadsheetId, entries, sheetsWriteClient) {
  if (entries.length === 0) return;
  await withRetry(() =>
    sheetsWriteClient.spreadsheets.values.batchUpdate({
      spreadsheetId,
      requestBody: {
        valueInputOption: 'RAW',
        data: entries.map(e => ({ range: e.range, values: e.values })),
      },
    })
  );
}

module.exports = { toCellNotation, buildPayload, execute };
