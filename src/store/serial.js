let counter = 0;

function next() {
  return ++counter;
}

function reset() {
  counter = 0;
}

module.exports = { next, reset };
