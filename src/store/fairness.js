let _enabled = false;
let _delayPerWinSec = 1;

function isEnabled() { return _enabled; }
function setEnabled(value) { _enabled = !!value; }
function getDelayPerWinSec() { return _delayPerWinSec; }
function setDelayPerWinSec(sec) {
  if (!Number.isInteger(sec) || sec < 0 || sec > 10) {
    throw new Error('delayPerWinSec 須為 0～10 的整數');
  }
  _delayPerWinSec = sec;
}

module.exports = { isEnabled, setEnabled, getDelayPerWinSec, setDelayPerWinSec };
