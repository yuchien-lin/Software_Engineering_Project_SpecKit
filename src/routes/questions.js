const express = require('express');
const { requireTeacher } = require('../middleware/accessControl');
const { createDriveClient, createSheetsClient, listWorksheets } = require('../services/sheetsService');
const { parseWorksheet } = require('../services/worksheetParser');
const store = require('../store/questions');
const config = require('../config');
const submitQueue = require('../store/submitQueue');
const rankingModule = require('../store/ranking');
const answersBatchService = require('../services/answersBatchService');
const answersStore = require('../store/answers');
const serial = require('../store/serial');
const activityPhase = require('../store/activityPhase');

const router = express.Router();

// T015: GET /api/teacher/worksheets
router.get('/api/teacher/worksheets', requireTeacher, async (req, res) => {
  try {
    const driveClient = createDriveClient(config.googleKeyPath);
    const worksheets = await listWorksheets(driveClient, config.googleFolderId);
    res.json({ ok: true, worksheets });
  } catch (err) {
    const statusCode = err.status ?? err.code;
    const status = statusCode === 403 ? 403 : 500;
    res.status(status).json({ ok: false, error: err.message });
  }
});

// T016: POST /api/teacher/import
router.post('/api/teacher/import', requireTeacher, async (req, res) => {
  let spreadsheetId = req.body.spreadsheetId;
  if (!spreadsheetId && req.body.url) {
    const m = req.body.url.match(/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (!m) {
      return res.status(400).json({ ok: false, error: '連結格式有誤，請貼上有效的 Google Sheets 連結' });
    }
    spreadsheetId = m[1];
  }
  if (!spreadsheetId) {
    return res.status(400).json({ ok: false, error: '請提供 spreadsheetId 或 url' });
  }
  if (store.hasOpenQuestion()) {
    return res.status(409).json({ ok: false, error: '有題目正在開放中，請先停止所有開放中的題目後再重新匯入' });
  }
  try {
    const sheetsClient = createSheetsClient(config.googleKeyPath);
    const questions = await parseWorksheet({ spreadsheetId, sheetsClient });
    store.setWorksheet(spreadsheetId, questions);
    // FR-021：清除上一輪資料並通知所有連線用戶
    answersBatchService.stopAll();
    answersStore.clear();
    rankingModule.clear();
    submitQueue.reset();
    serial.reset();
    activityPhase.clearPublished();
    activityPhase.nextRound();
    const io = req.app.get('io');
    if (io) io.emit('worksheet:imported', { round: activityPhase.getRound() });
    res.json({ ok: true, round: activityPhase.getRound(), questions: store.getAll() });
  } catch (err) {
    const statusCode = err.status ?? err.code;
    if (statusCode === 403 || statusCode === 404) {
      return res.status(403).json({ ok: false, error: '無法讀取學習單，請確認服務帳戶已取得試算表存取權限' });
    }
    res.status(422).json({ ok: false, error: err.message });
  }
});

// T017: GET /api/teacher/questions（依賴 store，不依賴 parser）
router.get('/api/teacher/questions', requireTeacher, (req, res) => {
  const questions = store.getAll().map(q => {
    const { first, firstConfirmed } = answersBatchService.buildAnswerList(q.questionNumber);
    return { ...q, first, firstConfirmed };
  });
  res.json({ ok: true, worksheetId: store.getWorksheetId(), questions });
});

// T012: GET /api/teacher/questions/:questionNumber/answers
router.get('/api/teacher/questions/:questionNumber/answers', requireTeacher, (req, res) => {
  const qn = req.params.questionNumber;
  const q = store.get(qn);
  if (!q) return res.status(404).json({ ok: false, error: '找不到指定題目' });
  const { answers, first, firstConfirmed } = answersBatchService.buildAnswerList(qn);
  if (q.status === 'OPEN') {
    const io = req.app.get('io');
    if (io) answersBatchService.start(qn, io);
  }
  return res.json({ ok: true, questionNumber: qn, status: q.status, first, firstConfirmed, answers });
});

// T008: PATCH /api/teacher/questions/open-all
router.patch('/api/teacher/questions/open-all', requireTeacher, (req, res) => {
  const io = req.app.get('io');
  const all = store.getAll();
  let opened = 0;
  for (const q of all) {
    if (q.status === 'CLOSED') {
      try {
        store.updateStatus(q.questionNumber, 'OPEN');
        if (io) io.emit('question:open', { questionNumber: q.questionNumber });
        if (io) answersBatchService.start(q.questionNumber, io);
        opened++;
      } catch {
        // 跳過無法開放的題目
      }
    }
  }
  res.json({ ok: true, opened });
});

// T023: PATCH /api/teacher/questions/:questionNumber/open
router.patch('/api/teacher/questions/:questionNumber/open', requireTeacher, (req, res) => {
  const q = store.get(req.params.questionNumber);
  if (!q) return res.status(404).json({ ok: false, error: '找不到指定題目' });
  try {
    const updated = store.updateStatus(req.params.questionNumber, 'OPEN');
    const io = req.app.get('io');
    if (io) io.emit('question:open', { questionNumber: req.params.questionNumber });
    if (io) answersBatchService.start(req.params.questionNumber, io);
    res.json({ ok: true, questionNumber: updated.questionNumber, status: updated.status });
  } catch (err) {
    res.status(409).json({ ok: false, error: err.message });
  }
});

// T024/T015: PATCH /api/teacher/questions/:questionNumber/finish
router.patch('/api/teacher/questions/:questionNumber/finish', requireTeacher, (req, res) => {
  const q = store.get(req.params.questionNumber);
  if (!q) return res.status(404).json({ ok: false, error: '找不到指定題目' });
  try {
    const updated = store.updateStatus(req.params.questionNumber, 'FINISHED');
    const io = req.app.get('io');
    if (io) io.emit('question:finish', { questionNumber: req.params.questionNumber });
    submitQueue.processAll();
    rankingModule.finalizeRanking(req.params.questionNumber);
    answersBatchService.stop(req.params.questionNumber);
    res.json({ ok: true, questionNumber: updated.questionNumber, status: updated.status });
  } catch (err) {
    res.status(409).json({ ok: false, error: err.message });
  }
});

module.exports = router;
