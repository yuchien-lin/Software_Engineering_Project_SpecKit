const express = require('express');
const { requireTeacher } = require('../middleware/accessControl');
const { createSheetsWriteClient } = require('../services/sheetsService');
const { buildPayload, execute } = require('../services/writeBackService');
const questionsStore = require('../store/questions');
const activityPhase = require('../store/activityPhase');
const writeBackQueue = require('../store/writeBackQueue');
const config = require('../config');
const activityLock = require('../store/activityLock');

const router = express.Router();

router.post('/api/teacher/write-back', requireTeacher, async (req, res) => {
  const spreadsheetId = questionsStore.getWorksheetId();
  if (!spreadsheetId) {
    return res.status(400).json({ ok: false, error: '尚未匯入學習單' });
  }

  try {
    await writeBackQueue.enqueue(async () => {
      const publishedQns = activityPhase.getPublished();
      if (publishedQns.length === 0) {
        return res.status(400).json({ ok: false, error: '沒有可寫回的題目' });
      }

      const { entries, writtenCount } = buildPayload(publishedQns);
      if (entries.length === 0) {
        return res.json({ ok: true, writtenCount: 0 });
      }

      const sheetsWriteClient = createSheetsWriteClient(config.googleKeyPath);
      await execute(spreadsheetId, entries, sheetsWriteClient);
      activityLock.lock();
      res.json({ ok: true, writtenCount });
    });
  } catch (err) {
    const statusCode = err.status ?? err.code;
    if (statusCode === 403) return res.status(502).json({ ok: false, error: '沒有編輯權限' });
    if (statusCode === 404) return res.status(502).json({ ok: false, error: '找不到學習單' });
    if (statusCode === 429) return res.status(502).json({ ok: false, error: '寫入請求過於頻繁，請稍後再試' });
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 500) {
      return res.status(502).json({ ok: false, error: '寫入失敗，請稍後再試' });
    }
    res.status(502).json({ ok: false, error: '無法連線至雲端服務，請稍後再試' });
  }
});

module.exports = router;
