const countdownStore = require('../store/countdown');

function startFor(qn, timeLimitSec, io) {
  if (timeLimitSec == null) return;
  const startedAtMs = Date.now();
  countdownStore.start(qn, timeLimitSec, startedAtMs, () => {
    const questionsStore = require('../store/questions');
    const submitQueue = require('../store/submitQueue');
    const rankingModule = require('../store/ranking');
    const answersBatchService = require('../services/answersBatchService');
    const scoreService = require('../services/scoreService');
    try {
      questionsStore.updateStatus(qn, 'FINISHED');
    } catch (_) { return; }
    if (io) io.emit('question:finish', { questionNumber: qn });
    submitQueue.processAll();
    rankingModule.finalizeRanking(qn);
    answersBatchService.stop(qn);
    scoreService.recompute(io);
  });
  return startedAtMs;
}

function cancelFor(qn) {
  countdownStore.cancel(qn);
}

function cancelAll() {
  countdownStore.cancelAll();
}

module.exports = { startFor, cancelFor, cancelAll };
