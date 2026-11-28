process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { listWorksheets, withRetry } = require('../src/services/sheetsService');

function makeDriveClient(files, errorCode) {
  return {
    files: {
      list: async () => {
        if (errorCode) {
          const err = new Error('api error');
          err.status = errorCode;
          throw err;
        }
        return { data: { files } };
      },
    },
  };
}

test('listWorksheets: 正常回應時回傳學習單清單', async () => {
  const client = makeDriveClient([{ id: 'id1', name: '學習單A' }]);
  const result = await listWorksheets(client, 'folder-id');
  assert.strictEqual(result.length, 1);
  assert.strictEqual(result[0].name, '學習單A');
});

test('listWorksheets: 資料夾無學習單時拋出錯誤', async () => {
  const client = makeDriveClient([]);
  await assert.rejects(() => listWorksheets(client, 'folder-id'), /沒有可用的學習單/);
});

test('listWorksheets: 403 時不重試且拋出資料夾權限錯誤訊息', async () => {
  let calls = 0;
  const client = {
    files: {
      list: async () => {
        calls++;
        const err = new Error('forbidden');
        err.status = 403;
        throw err;
      },
    },
  };
  await assert.rejects(
    () => listWorksheets(client, 'folder-id'),
    /無法讀取雲端資料夾/
  );
  assert.strictEqual(calls, 1); // 不重試
});

test('listWorksheets: 404 時不重試且拋出資料夾錯誤訊息', async () => {
  let calls = 0;
  const client = {
    files: {
      list: async () => {
        calls++;
        const err = new Error('not found');
        err.status = 404;
        throw err;
      },
    },
  };
  await assert.rejects(
    () => listWorksheets(client, 'folder-id'),
    /無法讀取雲端資料夾/
  );
  assert.strictEqual(calls, 1); // 不重試
});

test('withRetry: 連線失敗後重試 2 次仍失敗時拋出錯誤', async () => {
  let calls = 0;
  await assert.rejects(
    () => withRetry(async () => { calls++; throw new Error('連線失敗'); }, 2, 0),
    /無法連線至雲端服務/
  );
  assert.strictEqual(calls, 3); // 1 initial + 2 retries
});

test('withRetry: 第二次嘗試成功時回傳結果', async () => {
  let calls = 0;
  const result = await withRetry(async () => {
    calls++;
    if (calls < 2) throw new Error('暫時失敗');
    return 'ok';
  }, 2, 0);
  assert.strictEqual(result, 'ok');
  assert.strictEqual(calls, 2);
});

test('withRetry: 403 錯誤不重試直接拋出', async () => {
  let calls = 0;
  await assert.rejects(
    () => withRetry(async () => {
      calls++;
      const err = new Error('forbidden');
      err.status = 403;
      throw err;
    }, 2, 0),
    /forbidden/
  );
  assert.strictEqual(calls, 1); // 不重試
});
