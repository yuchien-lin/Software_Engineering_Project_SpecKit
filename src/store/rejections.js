const _rejected = new Map();

function reject(qn, serialNumber) {
  if (!_rejected.has(qn)) _rejected.set(qn, new Set());
  _rejected.get(qn).add(serialNumber);
}

function restore(qn, serialNumber) {
  const set = _rejected.get(qn);
  if (set) set.delete(serialNumber);
}

function isRejected(qn, serialNumber) {
  const set = _rejected.get(qn);
  return set ? set.has(serialNumber) : false;
}

function getRejected(qn) {
  return _rejected.get(qn) || new Set();
}

function clear() {
  _rejected.clear();
}

module.exports = { reject, restore, isRejected, getRejected, clear };
