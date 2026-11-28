const { destroySession } = require('./sessionManager');

async function logout(req, res) {
  await destroySession(req);
  return res.json({ ok: true });
}

module.exports = { logout };
