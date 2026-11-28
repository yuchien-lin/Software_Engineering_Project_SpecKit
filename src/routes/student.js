const express = require('express');
const path = require('path');
const { validateStudentId, validateGroup } = require('../services/inputValidator');
const { loginOrReconnect } = require('../services/studentAuth');
const studentsStore = require('../store/students');
const { requireStudent } = require('../middleware/accessControl');

const router = express.Router();

// 學生登入頁面
router.get('/student/login', (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/student/login.html'));
});

// 取得目前登入學生資訊（供 waiting.html 使用）
router.get('/api/student/me', requireStudent, (req, res) => {
  const student = studentsStore.get(req.session.userId);
  return res.json({
    ok: true,
    studentId: req.session.userId,
    group: student ? student.group : null,
  });
});

// 學生登入
router.post('/api/student/login', async (req, res) => {
  const { studentId: rawId, group } = req.body;

  const idValidation = validateStudentId(rawId);
  if (!idValidation.ok) {
    return res.status(400).json({ ok: false, error: idValidation.error });
  }

  // 組別空白檢查（validateGroup 不區分「空白」與「非正整數」）
  const groupStr = String(group === undefined || group === null ? '' : group).trim();
  if (!groupStr) {
    return res.status(400).json({ ok: false, error: '請輸入組別' });
  }

  const groupValidation = validateGroup(Number(groupStr));
  if (!groupValidation.ok) {
    return res.status(400).json({ ok: false, error: groupValidation.error });
  }

  const studentId = rawId.trim();
  const result = await loginOrReconnect(studentId, Number(groupStr), req.sessionStore, req);

  if (!result.ok) {
    return res.status(409).json({
      ok: false,
      error: result.error,
      registeredGroup: result.registeredGroup,
    });
  }

  const payload = { ok: true, studentId: result.studentId, group: result.group };
  if (result.reconnected) payload.reconnected = true;
  return res.json(payload);
});

// 等待畫面（需已登入）
router.get('/student/waiting', requireStudent, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/student/waiting.html'));
});

module.exports = router;
