const rejectionsStore = require('../store/rejections');
const scoreService = require('./scoreService');

function reject(qn, serialNumber, io) {
  rejectionsStore.reject(qn, serialNumber);
  scoreService.recompute(io);
}

function restore(qn, serialNumber, io) {
  rejectionsStore.restore(qn, serialNumber);
  scoreService.recompute(io);
}

module.exports = { reject, restore };
