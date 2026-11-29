const _answers = new Map();

function save(answer) {
  const list = _answers.get(answer.questionNumber) || [];
  list.push(answer);
  _answers.set(answer.questionNumber, list);
}

function findFirst(questionNumber, studentId) {
  const list = _answers.get(questionNumber) || [];
  return list.find(a => a.studentId === studentId && !a.isDuplicate) || null;
}

function getRanking(questionNumber) {
  const list = _answers.get(questionNumber) || [];
  return list
    .filter(a => !a.isDuplicate)
    .sort((a, b) => {
      if (a.adjudicatedAt < b.adjudicatedAt) return -1;
      if (a.adjudicatedAt > b.adjudicatedAt) return 1;
      return a.serialNumber - b.serialNumber;
    });
}

function getAllByQuestion(questionNumber, opts = {}) {
  const list = _answers.get(questionNumber) || [];
  if (opts.excludeDuplicates) return list.filter(a => !a.isDuplicate);
  return [...list];
}

function getAdjudicatedRanking(questionNumber) {
  const list = _answers.get(questionNumber) || [];
  return list
    .filter(a => !a.isDuplicate && a.adjudicatedAt !== null)
    .sort((a, b) => {
      if (a.adjudicatedAt < b.adjudicatedAt) return -1;
      if (a.adjudicatedAt > b.adjudicatedAt) return 1;
      return a.serialNumber - b.serialNumber;
    });
}

function clear() {
  _answers.clear();
}

module.exports = { save, findFirst, getRanking, getAllByQuestion, getAdjudicatedRanking, clear };
