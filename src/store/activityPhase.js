let _isSettling = false;
let _published = new Set();
let _round = 0;

function isSettling() {
  return _isSettling;
}

function setSettling(value) {
  _isSettling = value;
}

function markPublished(questionNumbers) {
  for (const qn of questionNumbers) {
    _published.add(qn);
  }
}

function getPublished() {
  return Array.from(_published);
}

function clearPublished() {
  _published = new Set();
}

function nextRound() {
  _round += 1;
}

function getRound() {
  return _round;
}

function reset() {
  _isSettling = false;
  _published = new Set();
  _round = 0;
}

module.exports = { isSettling, setSettling, markPublished, getPublished, clearPublished, nextRound, getRound, reset };
