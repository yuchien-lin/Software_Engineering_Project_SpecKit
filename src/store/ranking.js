const answersStore = require('./answers');

const _finalResults = new Map();

function getProvisionalFirst(questionNumber) {
  const ranking = answersStore.getAdjudicatedRanking(questionNumber);
  return ranking[0] || null;
}

function updateProvisionalRanking(questionNumber) {
  // 由 QueueProcessor 在每次處理非重複筆後呼叫；暫定第一名由 getProvisionalFirst() 即時計算
}

function finalizeRanking(questionNumber) {
  const ranking = answersStore.getAdjudicatedRanking(questionNumber);
  _finalResults.set(questionNumber, ranking);
}

function getFinalFirst(questionNumber) {
  if (!_finalResults.has(questionNumber)) return null;
  const ranking = _finalResults.get(questionNumber);
  let rejectionsStore;
  try {
    rejectionsStore = require('./rejections');
  } catch (_) {
    return ranking[0] || null;
  }
  return ranking.find(a => !rejectionsStore.isRejected(questionNumber, a.serialNumber)) || null;
}

function clear() {
  _finalResults.clear();
}

module.exports = { getProvisionalFirst, updateProvisionalRanking, finalizeRanking, getFinalFirst, clear };
