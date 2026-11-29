// 教師存取控制（三向分支）
function requireTeacher(req, res, next) {
  const s = req.session;
  const isApi = (req.path || req.url || '').startsWith('/api/');
  if (!s || !s.userId) {
    if (isApi) return res.status(403).json({ ok: false, error: '請先登入' });
    return res.redirect('/teacher/login');
  }
  if (s.role === 'student') return res.status(403).send('權限不足');
  if (Date.now() > s.expiresAt) {
    if (isApi) return res.status(403).json({ ok: false, error: '登入已過期' });
    return res.redirect('/teacher/login?expired=1');
  }
  return next();
}

// 學生存取控制（二向分支）
function requireStudent(req, res, next) {
  const s = req.session;
  if (!s || !s.userId) return res.redirect('/student/login');
  if (Date.now() > s.expiresAt) return res.redirect('/student/login?expired=1');
  return next();
}

// 學生 API 存取控制（回傳 JSON 401，不 redirect）
function requireStudentApi(req, res, next) {
  const s = req.session;
  if (!s || !s.userId) {
    return res.status(401).json({ ok: false, error: '請先登入', redirect: '/student/login' });
  }
  if (Date.now() > s.expiresAt) {
    return res.status(401).json({ ok: false, error: '登入已過期，請重新登入', redirect: '/student/login?expired=1' });
  }
  return next();
}

module.exports = { requireTeacher, requireStudent, requireStudentApi };
