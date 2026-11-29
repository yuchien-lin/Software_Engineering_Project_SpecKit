const express = require('express');
const path = require('path');
const { validateTeacherFields } = require('../services/inputValidator');
const { verifyTeacher } = require('../services/teacherAuth');
const { createSession } = require('../services/sessionManager');
const { requireTeacher } = require('../middleware/accessControl');
const { logout } = require('../services/teacherLogout');

const router = express.Router();

router.post('/api/teacher/login', (req, res) => {
  const { account, password } = req.body;

  const validation = validateTeacherFields(account, password);
  if (!validation.ok) {
    return res.status(400).json({ ok: false, error: validation.error });
  }

  if (!verifyTeacher(account, password)) {
    return res.status(401).json({ ok: false, error: '帳號或密碼錯誤' });
  }

  createSession(req, account, 'teacher');
  return res.json({ ok: true });
});

router.get('/teacher/login', (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/teacher/login.html'));
});

router.get('/teacher/console', requireTeacher, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/teacher/console.html'));
});

router.get('/teacher/question/:questionNumber', requireTeacher, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/teacher/question.html'));
});

router.post('/api/teacher/logout', requireTeacher, async (req, res) => {
  return logout(req, res);
});

module.exports = router;
