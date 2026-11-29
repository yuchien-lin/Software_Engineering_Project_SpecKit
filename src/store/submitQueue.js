const answersStore = require('./answers');
const rankingModule = require('./ranking');

const _queue = [];
const _processedSet = new Set();

function enqueue(answer) {
  _queue.push(answer);
}

function dequeueAll() {
  return _queue.splice(0);
}

function getPendingCount() {
  return _queue.length;
}

function processAll() {
  const items = dequeueAll();
  items.sort((a, b) => a.serialNumber - b.serialNumber);
  for (const answer of items) {
    const key = `${answer.studentId}:${answer.questionNumber}`;
    if (_processedSet.has(key)) {
      answer.isDuplicate = true;
    } else {
      _processedSet.add(key);
      answer.adjudicatedAt = answer.receivedAtHr + BigInt(answer.delayMs || 0) * 1_000_000n;
      rankingModule.updateProvisionalRanking(answer.questionNumber);
    }
  }
}

function reset() {
  _queue.splice(0);
  _processedSet.clear();
}

module.exports = { enqueue, dequeueAll, getPendingCount, processAll, reset };
