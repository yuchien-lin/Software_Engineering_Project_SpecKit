// studentId → Socket 對應 Map（供踢除推播與過期偵測使用）
const sockets = new Map();

function get(studentId) { return sockets.get(studentId); }
function set(studentId, socket) { sockets.set(studentId, socket); }
function del(studentId) { sockets.delete(studentId); }
function getAll() { return sockets; }

module.exports = { get, set, del, getAll };
