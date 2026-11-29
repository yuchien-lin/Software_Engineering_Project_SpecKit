const express = require('express');
const { requireTeacher } = require('../middleware/accessControl');
const csvExportService = require('../services/csvExportService');
const answersStore = require('../store/answers');
const questionsStore = require('../store/questions');
const rankingModule = require('../store/ranking');
const rejectionsStore = require('../store/rejections');
const groupScore = require('../store/groupScore');
const fairnessStore = require('../store/fairness');
const activityLock = require('../store/activityLock');
const scoreService = require('../services/scoreService');
const rejectionService = require('../services/rejectionService');

const router = express.Router();

// GET /api/teacher/scores
router.get('/api/teacher/scores', requireTeacher, (req, res) => {
  res.json({ ok: true, scores: groupScore.getAll() });
});

// GET /api/teacher/export-csv
router.get('/api/teacher/export-csv', requireTeacher, (req, res) => {
  const rows = csvExportService.buildRows(answersStore, questionsStore, rankingModule, rejectionsStore);
  const buf = csvExportService.toCsvBuffer(rows);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="answers.csv"');
  res.send(buf);
});

// T037: POST /api/teacher/questions/:qn/reject
router.post('/api/teacher/questions/:qn/reject', requireTeacher, (req, res) => {
  const qn = req.params.qn;
  const io = req.app.get('io');
  if (activityLock.isLocked()) {
    return res.status(409).json({ ok: false, error: '活動已鎖定' });
  }
  const q = questionsStore.get(qn);
  if (!q || q.status !== 'FINISHED') {
    return res.status(409).json({ ok: false, error: '題目尚未停止，不能駁回' });
  }
  const { serialNumber } = req.body;
  const currentFirst = rankingModule.getFinalFirst(qn);
  if (!currentFirst || currentFirst.serialNumber !== serialNumber) {
    return res.status(409).json({ ok: false, error: '只能駁回目前的第一名' });
  }
  const allAnswers = answersStore.getAllByQuestion(qn);
  const answer = allAnswers.find(a => a.serialNumber === serialNumber);
  if (!answer) {
    return res.status(404).json({ ok: false, error: '找不到指定回答' });
  }
  rejectionService.reject(qn, serialNumber, io);
  const newFirst = rankingModule.getFinalFirst(qn);
  if (newFirst == null) {
    return res.json({ ok: true, first: null, message: '無有效回答可遞補' });
  }
  return res.json({ ok: true });
});

// T038: POST /api/teacher/questions/:qn/reject-cancel
router.post('/api/teacher/questions/:qn/reject-cancel', requireTeacher, (req, res) => {
  const qn = req.params.qn;
  const io = req.app.get('io');
  if (activityLock.isLocked()) {
    return res.status(409).json({ ok: false, error: '活動已鎖定' });
  }
  const q = questionsStore.get(qn);
  if (!q || q.status !== 'FINISHED') {
    return res.status(409).json({ ok: false, error: '題目尚未停止，不能取消駁回' });
  }
  const { serialNumber } = req.body;
  rejectionService.restore(qn, serialNumber, io);
  return res.json({ ok: true });
});

// T032: GET /api/teacher/fairness
router.get('/api/teacher/fairness', requireTeacher, (req, res) => {
  res.json({
    ok: true,
    enabled: fairnessStore.isEnabled(),
    delayPerWinSec: fairnessStore.getDelayPerWinSec(),
  });
});

// T033: PUT /api/teacher/fairness
router.put('/api/teacher/fairness', requireTeacher, (req, res) => {
  const io = req.app.get('io');
  const questionsStore = require('../store/questions');
  if (questionsStore.hasOpenQuestion()) {
    return res.status(409).json({ ok: false, error: '有題目開放中，不能修改公平搶答設定' });
  }
  const { enabled, delayPerWinSec } = req.body;
  if (enabled !== undefined) {
    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ ok: false, error: 'enabled 須為布林值' });
    }
    fairnessStore.setEnabled(enabled);
  }
  if (delayPerWinSec !== undefined) {
    if (!Number.isInteger(delayPerWinSec) || delayPerWinSec < 0 || delayPerWinSec > 10) {
      return res.status(400).json({ ok: false, error: 'delayPerWinSec 須為 0～10 的整數' });
    }
    fairnessStore.setDelayPerWinSec(delayPerWinSec);
  }
  res.json({
    ok: true,
    enabled: fairnessStore.isEnabled(),
    delayPerWinSec: fairnessStore.getDelayPerWinSec(),
  });
});

module.exports = router;
