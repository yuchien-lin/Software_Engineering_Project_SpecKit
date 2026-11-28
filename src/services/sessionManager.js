const SESSION_TTL_MS = 4 * 60 * 60 * 1000; // 4 小時

// 建立 Session，存入 userId、role 與到期時間
function createSession(req, userId, role) {
  req.session.userId = userId;
  req.session.role = role;
  req.session.expiresAt = Date.now() + SESSION_TTL_MS;
}

// 銷毀目前請求的 Session
function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy((err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

// 以 userId 找出並銷毀所有對應 Session（使用 sessionStore.all() 非同步 API）
function destroyByUserId(sessionStore, userId) {
  return new Promise((resolve, reject) => {
    sessionStore.all((err, sessions) => {
      if (err) return reject(err);

      const targets = Object.entries(sessions || {})
        .filter(([, s]) => s.userId === userId)
        .map(([sid]) => sid);

      if (targets.length === 0) return resolve();

      let remaining = targets.length;
      let firstError = null;

      targets.forEach((sid) => {
        sessionStore.destroy(sid, (e) => {
          if (e && !firstError) firstError = e;
          remaining -= 1;
          if (remaining === 0) {
            if (firstError) reject(firstError);
            else resolve();
          }
        });
      });
    });
  });
}

module.exports = { createSession, destroySession, destroyByUserId };
