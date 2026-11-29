const answersStore = require('./answers');

const _finalResults = new Map();

function getProvisionalFirst(questionNumber) {
  const ranking = answersStore.getRanking(questionNumber);
  return ranking[0] || null;
}

function updateProvisionalRanking(questionNumber) {
  // 由 QueueProcessor 在每次處理非重複筆後呼叫；暫定第一名由 getProvisionalFirst() 即時計算
}

function finalizeRanking(questionNumber) {
  const ranking = answersStore.getRanking(questionNumber);
  _finalResults.set(questionNumber, ranking[0] || null);
}

function getFinalFirst(questionNumber) {
  if (!_finalResults.has(questionNumber)) return null;
  return _finalResults.get(questionNumber) || null;
}

function clear() {
  _finalResults.clear();
}

module.exports = { getProvisionalFirst, updateProvisionalRanking, finalizeRanking, getFinalFirst, clear };
