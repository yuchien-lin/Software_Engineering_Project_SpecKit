const studentsStore = require('../store/students');
const socketsStore = require('../store/sockets');
const { createSession, destroyByUserId } = require('./sessionManager');

async function loginOrReconnect(studentId, group, sessionStore, req) {
  const existing = studentsStore.get(studentId);

  if (!existing) {
    // 首次登入：建立學生紀錄
    studentsStore.set(studentId, {
      studentId,
      group,
      connectionStatus: 'waiting',
      firstLoginAt: new Date(),
    });
    createSession(req, studentId, 'student');
    return { ok: true, studentId, group, reconnected: false };
  }

  if (existing.group !== group) {
    // 學號已存在且組別不符：拒絕
    return {
      ok: false,
      error: `此學號已登記為第 ${existing.group} 組，不可換組`,
      registeredGroup: existing.group,
    };
  }

  // 相同學號+相同組別：重新連線（作答紀錄保留，不刪除 students Map）
  // 通知舊裝置被踢除
  const existingSocket = socketsStore.get(studentId);
  if (existingSocket) {
    existingSocket.emit('session:kicked', { reason: '此帳號已從其他裝置登入' });
    existingSocket.disconnect(true);
  }
  await destroyByUserId(sessionStore, studentId);
  createSession(req, studentId, 'student');
  return { ok: true, studentId, group, reconnected: true };
}

module.exports = { loginOrReconnect };
