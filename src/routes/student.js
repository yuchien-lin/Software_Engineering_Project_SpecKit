const express = require('express');
const path = require('path');
const { validateStudentId, validateGroup } = require('../services/inputValidator');
const { loginOrReconnect } = require('../services/studentAuth');
const studentsStore = require('../store/students');
const { requireStudent, requireStudentApi } = require('../middleware/accessControl');
const questionsStore = require('../store/questions');
const answersStore = require('../store/answers');
const serial = require('../store/serial');
const answerValidator = require('../services/answerValidator');
const submitQueue = require('../store/submitQueue');
const activityPhase = require('../store/activityPhase');
const rankingModule = require('../store/ranking');
const fairnessService = require('../services/fairnessService');
let countdownStore;
try { countdownStore = require('../store/countdown'); } catch (_) {}
let groupScore;
try { groupScore = require('../store/groupScore'); } catch (_) {}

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

// GET /api/student/questions（T010）
router.get('/api/student/questions', requireStudentApi, (req, res) => {
  const studentId = req.session.userId;
  const student = studentsStore.get(studentId);
  const studentGroup = student ? student.group : null;
  const questions = questionsStore.getAll();
  const result = questions.map((q) => {
    const answer = answersStore.findFirst(q.questionNumber, studentId);
    let remainingSec = null;
    if (q.status === 'OPEN' && countdownStore) {
      const remMs = countdownStore.getRemaining(q.questionNumber);
      if (remMs != null) remainingSec = Math.max(0, remMs / 1000);
    }
    return {
      questionNumber: q.questionNumber,
      status: q.status,
      answerCells: q.answerCells.map(({ subLabel }) => ({ subLabel })),
      studentStatus: answer ? 'SUBMITTED' : 'NOT_ANSWERED',
      remainingSec,
    };
  });
  const responseData = { ok: true, round: activityPhase.getRound(), questions: result };
  const publishedQns = activityPhase.getPublished();
  if (publishedQns.length > 0) {
    responseData.publishedResults = publishedQns.map(qn => {
      const first = rankingModule.getFinalFirst(qn);
      return {
        questionNumber: qn,
        first: first ? { studentId: first.studentId, group: first.group } : null,
        myGroupWon: first !== null && first.group === studentGroup,
      };
    });
    if (groupScore) responseData.scores = groupScore.getAll();
  }
  return res.json(responseData);
});

// POST /api/student/answers（T012）
router.post('/api/student/answers', requireStudentApi, (req, res) => {
  const studentId = req.session.userId;
  const { questionNumber, content } = req.body;

  if (!questionNumber || !content || !Array.isArray(content.entries)) {
    return res.status(400).json({ ok: false, error: '請提供 questionNumber 與 content' });
  }

  // 步驟順序：流水號 → 時間戳 → 開放檢查 → 格式驗證 → 儲存 → 入佇列
  const serialNumber = serial.next();
  const receivedAtHr = process.hrtime.bigint();
  const receivedAt = Date.now();

  const question = questionsStore.get(questionNumber);
  if (!question) {
    return res.status(404).json({ ok: false, error: '找不到指定題目' });
  }

  if (!questionsStore.isQuestionOpen(questionNumber)) {
    return res.json({ ok: false, result: 'FINISHED' });
  }

  const validation = answerValidator.validate(content.entries);
  if (!validation.ok) {
    return res.json({ ok: false, result: 'INVALID', reason: validation.reason });
  }

  // 補入 subLabel
  const entries = content.entries.map((entry, i) => ({
    subLabel: (question.answerCells[i] || {}).subLabel || '',
    text: entry.text,
  }));

  const student = studentsStore.get(studentId);
  const group = student ? student.group : null;
  const delayMs = fairnessService.calcDelayMs(group, questionsStore, rankingModule);
  const answer = {
    questionNumber,
    studentId,
    group,
    content: { entries },
    receivedAt,
    receivedAtHr,
    serialNumber,
    adjudicatedAt: null,
    result: 'RECEIVED',
    invalidReason: null,
    isDuplicate: false,
    delayMs,
  };

  answersStore.save(answer);
  submitQueue.enqueue(answer);
  setImmediate(() => submitQueue.processAll());

  return res.json({ ok: true, result: 'RECEIVED' });
});

// 等待畫面（需已登入）
router.get('/student/waiting', requireStudent, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/student/waiting.html'));
});

// 題目選單頁（需已登入）
router.get('/student/questions', requireStudent, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/student/questions.html'));
});

// 作答頁（需已登入）
router.get('/student/answer', requireStudent, (req, res) => {
  return res.sendFile(path.join(__dirname, '../../public/student/answer.html'));
});

module.exports = router;
