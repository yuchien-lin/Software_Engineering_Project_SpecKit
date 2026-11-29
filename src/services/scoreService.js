const groupScore = require('../store/groupScore');
const rankingModule = require('../store/ranking');
const rejectionsStore = require('../store/rejections');
const activityPhase = require('../store/activityPhase');
const questionsStore = require('../store/questions');

function recompute(io) {
  groupScore.recompute(rankingModule, rejectionsStore);
  if (io) {
    io.to('teacher:room').emit('score:update', { scores: groupScore.getAll() });
    if (activityPhase.getPublished().length > 0) {
      const results = activityPhase.getPublished().map(qn => {
        const first = rankingModule.getFinalFirst(qn);
        return {
          questionNumber: qn,
          first: first ? { studentId: first.studentId, group: first.group } : null,
        };
      });
      io.emit('settle:updated', { results, scores: groupScore.getAll() });
    }
  }
}

module.exports = { recompute };
