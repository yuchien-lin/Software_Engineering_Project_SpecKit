const express = require('express');
const { requireTeacher } = require('../middleware/accessControl');
const questionsStore = require('../store/questions');
const submitQueue = require('../store/submitQueue');
const rankingModule = require('../store/ranking');
const answersBatchService = require('../services/answersBatchService');
const activityPhase = require('../store/activityPhase');
const scoreService = require('../services/scoreService');
const countdownService = require('../services/countdownService');

const router = express.Router();

router.post('/api/teacher/settle', requireTeacher, (req, res) => {
  if (activityPhase.isSettling()) {
    return res.status(409).json({ ok: false, error: '結算處理中，請稍候' });
  }
  activityPhase.setSettling(true);
  const io = req.app.get('io');
  try {
    const all = questionsStore.getAll();
    const openQuestions = all.filter(q => q.status === 'OPEN');
    for (const q of openQuestions) {
      questionsStore.updateStatus(q.questionNumber, 'FINISHED');
      if (io) io.emit('question:finish', { questionNumber: q.questionNumber });
      submitQueue.processAll();
      rankingModule.finalizeRanking(q.questionNumber);
      answersBatchService.stop(q.questionNumber);
    }
    const publishedSet = new Set(activityPhase.getPublished());
    const allFinished = questionsStore.getAll().filter(q => q.status === 'FINISHED');
    const newlyFinished = allFinished
      .filter(q => !publishedSet.has(q.questionNumber))
      .map(q => q.questionNumber);
    activityPhase.markPublished(newlyFinished);

    const publishedQns = activityPhase.getPublished();
    const results = publishedQns.map(qn => {
      const first = rankingModule.getFinalFirst(qn);
      return {
        questionNumber: qn,
        first: first ? { studentId: first.studentId, group: first.group } : null,
      };
    });
    if (io) io.emit('settle:published', { results });
    countdownService.cancelAll();
    scoreService.recompute(io);
    return res.json({ ok: true, results });
  } catch (err) {
    return res.status(500).json({ ok: false, error: '結算失敗' });
  } finally {
    activityPhase.setSettling(false);
  }
});

module.exports = router;
