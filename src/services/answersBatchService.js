const timers = new Map();

function start(qn, io) {
  if (timers.has(qn)) return;
  const state = { lastAdjudicatedCount: 0 };
  const timer = setInterval(() => {
    const answersStore = require('../store/answers');
    const rankingModule = require('../store/ranking');
    const all = answersStore.getAllByQuestion(qn, { excludeDuplicates: true });
    const adjudicated = all.filter((a) => a.adjudicatedAt !== null);
    if (adjudicated.length > state.lastAdjudicatedCount) {
      state.lastAdjudicatedCount = adjudicated.length;
      const q = require('../store/questions').get(qn);
      const status = q ? q.status : 'OPEN';
      const first = status === 'FINISHED'
        ? rankingModule.getFinalFirst(qn)
        : rankingModule.getProvisionalFirst(qn);
      const firstConfirmed = status === 'FINISHED';
      const answers = adjudicated.map((a, i) => ({
        rank: i + 1,
        studentId: a.studentId,
        group: a.group,
        entries: a.entries,
        adjudicatedAtMs: Number(a.adjudicatedAt / 1_000_000n),
      }));
      const payload = {
        questionNumber: qn,
        answers,
        first: first ? {
          studentId: first.studentId,
          group: first.group,
          adjudicatedAtMs: Number(first.adjudicatedAt / 1_000_000n),
        } : null,
        firstConfirmed,
      };
      io.to('teacher:room').emit('answers:batch', payload);
    }
  }, 300);
  timer.unref();
  timers.set(qn, { timer, state });
}

function stop(qn) {
  const entry = timers.get(qn);
  if (entry) {
    clearInterval(entry.timer);
    timers.delete(qn);
  }
}

function stopAll() {
  for (const [, entry] of timers) {
    clearInterval(entry.timer);
  }
  timers.clear();
}

module.exports = { start, stop, stopAll };
