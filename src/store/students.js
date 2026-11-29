// 學生狀態記憶體儲存（key: studentId）
const students = new Map();

function get(studentId) {
  return students.get(studentId);
}

function set(studentId, record) {
  students.set(studentId, record);
}

function del(studentId) {
  students.delete(studentId);
}

function getAll() {
  return students;
}

function clear() { students.clear(); }

module.exports = { get, set, del, getAll, clear };
