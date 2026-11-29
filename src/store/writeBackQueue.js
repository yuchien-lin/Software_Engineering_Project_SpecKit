let _chain = Promise.resolve();
let _writing = false;

function enqueue(task) {
  const result = _chain.then(() => {
    _writing = true;
    return task();
  }).finally(() => {
    _writing = false;
  });
  _chain = result.catch(() => {});
  return result;
}

function isWriting() {
  return _writing;
}

function reset() {
  _chain = Promise.resolve();
  _writing = false;
}

module.exports = { enqueue, isWriting, reset };
