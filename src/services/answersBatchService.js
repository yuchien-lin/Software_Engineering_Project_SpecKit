const answersStore = require('../store/answers');
const rankingModule = require('../store/ranking');
const questionsStore = require('../store/questions');
let rejectionsStore;
try { rejectionsStore = require('../store/rejections'); } catch (_) {}

const timers = new Map();

function buildAnswerList(qn) {
  const adjudicated = answersStore.getAdjudicatedRanking(qn);
  const q = questionsStore.get(qn);
  const status = q ? q.status : 'OPEN';
  const first = status === 'FINISHED'
    ? rankingModule.getFinalFirst(qn)
    : rankingModule.getProvisionalFirst(qn);
  const firstConfirmed = status === 'FINISHED';
  const answers = adjudicated.map((a, i) => ({
    rank: i + 1,
    serialNumber: a.serialNumber,
    studentId: a.studentId,
    group: a.group,
    entries: a.content.entries,
    adjudicatedAtMs: Number(a.adjudicatedAt / 1_000_000n),
    rejected: rejectionsStore ? rejectionsStore.isRejected(qn, a.serialNumber) : false,
  }));
  return {
    answers,
    first: first && first.adjudicatedAt !== null ? {
      serialNumber: first.serialNumber,
      studentId: first.studentId,
      group: first.group,
      adjudicatedAtMs: Number(first.adjudicatedAt / 1_000_000n),
    } : null,
    firstConfirmed,
  };
}

function start(qn, io) {
  if (timers.has(qn)) return;
  const state = { lastAdjudicatedCount: 0 };
  const timer = setInterval(() => {
    const adjudicated = answersStore.getAdjudicatedRanking(qn);
    if (adjudicated.length > state.lastAdjudicatedCount) {
      state.lastAdjudicatedCount = adjudicated.length;
      const { answers, first, firstConfirmed } = buildAnswerList(qn);
      const payload = { questionNumber: qn, answers, first, firstConfirmed };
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

function isRunning(qn) {
  return timers.has(qn);
}

module.exports = { start, stop, stopAll, buildAnswerList, isRunning };
