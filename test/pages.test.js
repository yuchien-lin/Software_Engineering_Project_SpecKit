// 整合測試：驗證合約中所有靜態頁面路徑能正確回應（實際 HTTP 請求）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

// 設定測試用環境變數（在載入 server 前設定，dotenv 不覆寫已存在的值）
process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SESSION_SECRET';

const { httpServer } = require('../src/server');

let baseUrl;

before(async () => {
  await new Promise((resolve) => {
    httpServer.listen(0, () => {
      baseUrl = `http://localhost:${httpServer.address().port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise((resolve, reject) => {
    httpServer.close((err) => (err ? reject(err) : resolve()));
  });
});

// 輔助：發出 GET 請求並傳回 { status, contentType }
function get(path) {
  return new Promise((resolve, reject) => {
    http.get(`${baseUrl}${path}`, (res) => {
      res.resume(); // 耗盡 body 以釋放連線
      res.on('end', () =>
        resolve({ status: res.statusCode, contentType: res.headers['content-type'] || '' })
      );
    }).on('error', reject);
  });
}

// --- 靜態頁面路由 ---

test('GET /teacher/login → 200 text/html', async () => {
  const { status, contentType } = await get('/teacher/login');
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});

test('GET /student/login → 200 text/html', async () => {
  const { status, contentType } = await get('/student/login');
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});

test('GET / → 200 text/html（首頁）', async () => {
  const { status, contentType } = await get('/');
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});

// --- 存取控制重新導向 ---

test('GET /teacher/console 無 Session → 302 導向 /teacher/login', async () => {
  const { status } = await get('/teacher/console');
  // redirect（302）表示存取控制正常運作（無 Session 時 requireTeacher 重新導向）
  assert.strictEqual(status, 302);
});
