const _scores = new Map();

function recompute(rankingStore, rejectionsStore) {
  _scores.clear();
  const studentsStore = require('./students');
  for (const student of studentsStore.getAll()) {
    const g = student.group;
    if (g !== undefined && g !== null && !_scores.has(g)) {
      _scores.set(g, 0);
    }
  }
  const questionsStore = require('./questions');
  for (const q of questionsStore.getAll()) {
    if (q.status !== 'FINISHED') continue;
    const first = rankingStore.getFinalFirst(q.questionNumber);
    if (!first) continue;
    const g = first.group;
    _scores.set(g, (_scores.get(g) || 0) + 1);
  }
}

function getAll() {
  const arr = Array.from(_scores.entries()).map(([group, score]) => ({ group, score }));
  arr.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const na = Number(a.group), nb = Number(b.group);
    if (!isNaN(na) && !isNaN(nb)) return na - nb;
    return String(a.group).localeCompare(String(b.group));
  });
  return arr;
}

function clear() {
  _scores.clear();
}

module.exports = { recompute, getAll, clear };
