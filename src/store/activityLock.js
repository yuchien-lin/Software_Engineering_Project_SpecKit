let _locked = false;

function isLocked() { return _locked; }
function lock() { _locked = true; }
function unlock() { _locked = false; }

module.exports = { isLocked, lock, unlock };
