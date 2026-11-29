'use strict';
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { buildRows, toCsvBuffer } = require('../src/services/csvExportService');

const HEADER = '題號,流水號,收件時間（毫秒）,學號,組別,答案,延遲（秒）,判定時間（毫秒）,順位,是否第一名,是否駁回';

function makeStubs({ answers = [], finalFirst = null, questions = [{ questionNumber: 'Q1' }], rejected = new Set() } = {}) {
  const answersStore = {
    getAdjudicatedRanking: (qn) => answers.filter(a => a.questionNumber === qn && a.adjudicatedAt != null),
    getAllByQuestion: (qn) => answers.filter(a => a.questionNumber === qn),
  };
  const questionsStore = { getAll: () => questions };
  const rankingStore = { getFinalFirst: () => finalFirst };
  const rejectionsStore = { isRejected: (qn, sn) => rejected.has(sn) };
  return { answersStore, questionsStore, rankingStore, rejectionsStore };
}

describe('csvExportService', () => {
  it('無回答時 toCsvBuffer 只含表頭', () => {
    const rows = buildRows(...Object.values(makeStubs()));
    const buf = toCsvBuffer(rows);
    const content = buf.toString('utf8').replace(/^﻿/, '');
    assert.equal(content.trim(), HEADER);
  });

  it('含一筆回答輸出正確欄位', () => {
    const answer = {
      questionNumber: 'Q1', serialNumber: 1, receivedAt: 1000, studentId: 'S1', group: 1,
      content: { entries: [{ text: '答案' }] }, delayMs: 0,
      adjudicatedAt: 1_000_000_000n, result: 'OK', invalidReason: null, isDuplicate: false,
    };
    const stubs = makeStubs({ answers: [answer], finalFirst: answer });
    const rows = buildRows(stubs.answersStore, stubs.questionsStore, stubs.rankingStore, stubs.rejectionsStore);
    const buf = toCsvBuffer(rows);
    const content = buf.toString('utf8').replace(/^﻿/, '');
    const lines = content.split('\r\n');
    assert.equal(lines.length, 2);
    const dataLine = lines[1];
    assert.ok(dataLine.includes('S1'));
    assert.ok(dataLine.includes('是'), '第一名欄位應為「是」');
    assert.ok(dataLine.includes('否'), '駁回欄位應為「否」');
  });

  it('UTF-8 BOM 正確輸出', () => {
    const rows = buildRows(...Object.values(makeStubs()));
    const buf = toCsvBuffer(rows);
    assert.equal(buf[0], 0xEF);
    assert.equal(buf[1], 0xBB);
    assert.equal(buf[2], 0xBF);
  });

  it('含逗號的欄位正確跳脫', () => {
    const answer = {
      questionNumber: 'Q1', serialNumber: 1, receivedAt: 1000, studentId: 'S1', group: 1,
      content: { entries: [{ text: 'a,b' }] }, delayMs: 0,
      adjudicatedAt: 1_000_000_000n, result: 'OK', invalidReason: null, isDuplicate: false,
    };
    const stubs = makeStubs({ answers: [answer] });
    const rows = buildRows(stubs.answersStore, stubs.questionsStore, stubs.rankingStore, stubs.rejectionsStore);
    const buf = toCsvBuffer(rows);
    const content = buf.toString('utf8').replace(/^﻿/, '');
    assert.ok(content.includes('"a,b"'));
  });

  it('題組多小題答案格式 (1) a；(2) b', () => {
    const answer = {
      questionNumber: 'Q1', serialNumber: 1, receivedAt: 1000, studentId: 'S1', group: 1,
      content: { entries: [{ text: 'a' }, { text: 'b' }] }, delayMs: 0,
      adjudicatedAt: 1_000_000_000n, result: 'OK', invalidReason: null, isDuplicate: false,
    };
    const stubs = makeStubs({ answers: [answer] });
    const rows = buildRows(stubs.answersStore, stubs.questionsStore, stubs.rankingStore, stubs.rejectionsStore);
    assert.ok(rows[0].answer.includes('(1) a'));
    assert.ok(rows[0].answer.includes('(2) b'));
  });
});
