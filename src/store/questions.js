// 題目狀態記憶體儲存
const CLOSED = 'CLOSED';
const OPEN = 'OPEN';
const FINISHED = 'FINISHED';

let worksheetId = null;
const questions = new Map();

function setWorksheet(newWorksheetId, parsedQuestions) {
  worksheetId = newWorksheetId;
  questions.clear();
  for (const q of parsedQuestions) {
    questions.set(q.questionNumber, {
      questionNumber: q.questionNumber,
      status: CLOSED,
      answerCells: q.answerCells,
      timeLimitSec: null,
    });
  }
}

function getAll() {
  return Array.from(questions.values());
}

function get(questionNumber) {
  return questions.get(questionNumber);
}

function updateStatus(questionNumber, newStatus) {
  const q = questions.get(questionNumber);
  if (!q) throw new Error('找不到指定題目');
  if (q.status === FINISHED && newStatus === OPEN) {
    throw new Error('此題已結束，無法重新開放');
  }
  if (q.status === CLOSED && newStatus === FINISHED) {
    throw new Error('此題尚未開放，無法直接結束');
  }
  if (q.status === OPEN && newStatus === OPEN) {
    throw new Error('此題目前已開放中');
  }
  if (q.status === FINISHED && newStatus === FINISHED) {
    throw new Error('此題已結束');
  }
  q.status = newStatus;
  return q;
}

function clear() {
  worksheetId = null;
  questions.clear();
}

function hasOpenQuestion() {
  for (const q of questions.values()) {
    if (q.status === OPEN) return true;
  }
  return false;
}

function isQuestionOpen(questionNumber) {
  const q = questions.get(questionNumber);
  return q !== undefined && q.status === OPEN;
}

function getWorksheetId() {
  return worksheetId;
}

function setTimeLimitSec(questionNumber, sec) {
  const q = questions.get(questionNumber);
  if (q) q.timeLimitSec = sec;
}

function getTimeLimitSec(questionNumber) {
  const q = questions.get(questionNumber);
  return q ? q.timeLimitSec : null;
}

module.exports = {
  setWorksheet,
  getAll,
  get,
  updateStatus,
  clear,
  hasOpenQuestion,
  isQuestionOpen,
  getWorksheetId,
  setTimeLimitSec,
  getTimeLimitSec,
};
