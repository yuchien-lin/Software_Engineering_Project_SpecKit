function escapeField(value) {
  const str = String(value == null ? '' : value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return '"' + str.replace(/"/g, '""') + '"';
  }
  return str;
}

function boolStr(v) {
  return v ? '是' : '否';
}

function formatAnswer(content) {
  if (!content || !content.entries) return '';
  if (content.entries.length === 1) return content.entries[0].text || '';
  return content.entries.map((e, i) => `(${i + 1}) ${e.text || ''}`).join('；');
}

function buildRows(answersStore, questionsStore, rankingStore, rejectionsStore) {
  const rows = [];
  for (const q of questionsStore.getAll()) {
    const qn = q.questionNumber;
    const adjudicated = answersStore.getAdjudicatedRanking(qn);
    const finalFirst = rankingStore.getFinalFirst(qn);
    adjudicated.forEach((a, i) => {
      rows.push({
        questionNumber: qn,
        serialNumber: a.serialNumber,
        receivedAt: a.receivedAt,
        studentId: a.studentId,
        group: a.group,
        answer: formatAnswer(a.content),
        delaySeconds: (a.delayMs || 0) / 1000,
        adjudicatedAtMs: Number(a.adjudicatedAt / 1_000_000n),
        rank: i + 1,
        isFirst: !!(finalFirst && finalFirst.serialNumber === a.serialNumber),
        isRejected: rejectionsStore.isRejected(qn, a.serialNumber),
      });
    });
    // also include duplicates (rank=null)
    const all = answersStore.getAllByQuestion(qn, {});
    const adjudicatedSns = new Set(adjudicated.map(a => a.serialNumber));
    for (const a of all) {
      if (!adjudicatedSns.has(a.serialNumber)) {
        rows.push({
          questionNumber: qn,
          serialNumber: a.serialNumber,
          receivedAt: a.receivedAt,
          studentId: a.studentId,
          group: a.group,
          answer: formatAnswer(a.content),
          delaySeconds: (a.delayMs || 0) / 1000,
          adjudicatedAtMs: a.adjudicatedAt != null ? Number(a.adjudicatedAt / 1_000_000n) : '',
          rank: null,
          isFirst: false,
          isRejected: rejectionsStore.isRejected(qn, a.serialNumber),
        });
      }
    }
  }
  return rows;
}

const HEADER = ['題號', '流水號', '收件時間（毫秒）', '學號', '組別', '答案', '延遲（秒）', '判定時間（毫秒）', '順位', '是否第一名', '是否駁回'];

function toCsvBuffer(rows) {
  const lines = [HEADER.map(escapeField).join(',')];
  for (const row of rows) {
    lines.push([
      escapeField(row.questionNumber),
      escapeField(row.serialNumber),
      escapeField(row.receivedAt),
      escapeField(row.studentId),
      escapeField(row.group),
      escapeField(row.answer),
      escapeField(row.delaySeconds),
      escapeField(row.adjudicatedAtMs),
      escapeField(row.rank == null ? '' : row.rank),
      escapeField(boolStr(row.isFirst)),
      escapeField(boolStr(row.isRejected)),
    ].join(','));
  }
  const csv = lines.join('\r\n');
  const bom = '﻿';
  return Buffer.from(bom + csv, 'utf8');
}

module.exports = { buildRows, toCsvBuffer };
