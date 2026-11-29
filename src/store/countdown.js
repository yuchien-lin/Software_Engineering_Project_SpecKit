const _timers = new Map();

function start(qn, timeLimitSec, startedAtMs, onExpire) {
  cancel(qn);
  const remaining = timeLimitSec * 1000 - (Date.now() - startedAtMs);
  if (remaining <= 0) {
    onExpire();
    return;
  }
  const timeoutHandle = setTimeout(() => {
    _timers.delete(qn);
    onExpire();
  }, remaining);
  if (timeoutHandle.unref) timeoutHandle.unref();
  _timers.set(qn, { timeLimitSec, startedAtMs, timeoutHandle });
}

function cancel(qn) {
  const entry = _timers.get(qn);
  if (entry) {
    clearTimeout(entry.timeoutHandle);
    _timers.delete(qn);
  }
}

function cancelAll() {
  for (const [, entry] of _timers) {
    clearTimeout(entry.timeoutHandle);
  }
  _timers.clear();
}

function getRemaining(qn) {
  const entry = _timers.get(qn);
  if (!entry) return null;
  const remaining = entry.timeLimitSec * 1000 - (Date.now() - entry.startedAtMs);
  return remaining > 0 ? remaining : 0;
}

function getAll() {
  return Array.from(_timers.entries()).map(([questionNumber, { timeLimitSec, startedAtMs }]) => ({
    questionNumber, timeLimitSec, startedAtMs,
  }));
}

module.exports = { start, cancel, cancelAll, getRemaining, getAll };
