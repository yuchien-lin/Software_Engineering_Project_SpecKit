const fairnessStore = require('../store/fairness');

function calcDelayMs(group, questionsStore, rankingStore) {
  if (!fairnessStore.isEnabled()) return 0;
  let groupWins = 0;
  for (const q of questionsStore.getAll()) {
    if (q.status !== 'FINISHED') continue;
    const first = rankingStore.getFinalFirst(q.questionNumber);
    if (first && String(first.group) === String(group)) groupWins++;
  }
  return groupWins * fairnessStore.getDelayPerWinSec() * 1000;
}

module.exports = { calcDelayMs };
