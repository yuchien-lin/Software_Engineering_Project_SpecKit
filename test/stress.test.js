process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { describe, it, before } = require('node:test');
const assert = require('node:assert/strict');

describe('stress: 100 位學生同時送出', () => {
  let answersStore, submitQueue, serial;

  before(() => {
    ['../src/store/submitQueue', '../src/store/answers', '../src/store/ranking', '../src/store/serial'].forEach((m) => {
      delete require.cache[require.resolve(m)];
    });
    serial = require('../src/store/serial');
    serial.reset();
    answersStore = require('../src/store/answers');
    submitQueue = require('../src/store/submitQueue');
  });

  it('100 位學生流水號 1–100 無遺漏、無重複、依遞增排列（SC-002）', () => {
    const STUDENTS = 100;
    const text = '一'.repeat(290); // ~290 Unicode code points

    for (let i = 0; i < STUDENTS; i++) {
      const studentId = `S${i + 1}`;
      const sn = serial.next();
      const hr = process.hrtime.bigint();
      const answer = {
        questionNumber: 'Q1',
        studentId,
        group: (i % 10) + 1,
        content: { entries: [{ subLabel: '', text }] },
        receivedAt: Date.now(),
        receivedAtHr: hr,
        serialNumber: sn,
        adjudicatedAt: null,
        result: 'RECEIVED',
        invalidReason: null,
        isDuplicate: false,
      };
      answersStore.save(answer);
      submitQueue.enqueue(answer);
    }

    submitQueue.processAll();

    const all = answersStore.getAllByQuestion('Q1', {});
    const serialNumbers = all.map((a) => a.serialNumber).sort((x, y) => x - y);

    assert.equal(serialNumbers.length, STUDENTS, `答案筆數應為 ${STUDENTS}`);

    // 無重複
    const unique = new Set(serialNumbers);
    assert.equal(unique.size, STUDENTS, '流水號有重複');

    // 1–100 無遺漏
    for (let i = 1; i <= STUDENTS; i++) {
      assert.ok(unique.has(i), `流水號 ${i} 遺漏`);
    }

    // 依遞增排列（已 sort，驗證連續）
    for (let i = 0; i < STUDENTS; i++) {
      assert.equal(serialNumbers[i], i + 1);
    }
  });
});
