let _isSettling = false;
let _published = new Set();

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

function reset() {
  _isSettling = false;
  _published = new Set();
}

module.exports = { isSettling, setSettling, markPublished, getPublished, reset };
