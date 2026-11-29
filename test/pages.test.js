// 整合測試：驗證合約中所有靜態頁面路徑能正確回應（實際 HTTP 請求）
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');

// 設定測試用環境變數（在載入 server 前設定，dotenv 不覆寫已存在的值）
process.env.TEACHER_ACCOUNT = 'TEST_ACCOUNT';
process.env.TEACHER_PASSWORD = 'TEST_PASSWORD';
process.env.SESSION_SECRET = 'TEST_SESSION_SECRET';
process.env.GOOGLE_SERVICE_ACCOUNT_KEY_PATH = './credentials/fake.json';
process.env.GOOGLE_DRIVE_FOLDER_ID = 'fake-folder-id';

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

// 輔助：發出帶 Cookie 的 GET 請求
function getWithCookie(path, cookie) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path,
      method: 'GET',
      headers: cookie ? { Cookie: cookie } : {},
    };
    http.request(opts, (res) => {
      res.resume();
      res.on('end', () =>
        resolve({ status: res.statusCode, contentType: res.headers['content-type'] || '' })
      );
    }).on('error', reject).end();
  });
}

// 輔助：POST 學生登入並取得 Session Cookie
function postStudentLogin(body) {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify(body);
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path: '/api/student/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    };
    const req = http.request(opts, (res) => {
      res.resume();
      res.on('end', () =>
        resolve({ status: res.statusCode, cookie: (res.headers['set-cookie'] || [])[0] || '' })
      );
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// --- T029: 學生頁面路由存取控制 ---

test('GET /student/questions 無 Session → 302 導向 /student/login', async () => {
  const { status } = await get('/student/questions');
  assert.strictEqual(status, 302);
});

test('GET /student/questions 有學生 Session → 200 text/html', async () => {
  const { cookie } = await postStudentLogin({ studentId: 'PGTEST01', group: 1 });
  const { status, contentType } = await getWithCookie('/student/questions', cookie);
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});

test('GET /student/answer 無 Session → 302 導向 /student/login', async () => {
  const { status } = await get('/student/answer');
  assert.strictEqual(status, 302);
});

test('GET /student/answer 有學生 Session → 200 text/html', async () => {
  const { cookie } = await postStudentLogin({ studentId: 'PGTEST02', group: 2 });
  const { status, contentType } = await getWithCookie('/student/answer', cookie);
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});

// --- T033: 教師詳細頁存取控制 ---

// 輔助：POST 教師登入並取得 Session Cookie
function postTeacherLogin() {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({ account: 'TEST_ACCOUNT', password: 'TEST_PASSWORD' });
    const opts = {
      hostname: 'localhost',
      port: httpServer.address().port,
      path: '/api/teacher/login',
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) },
    };
    const req = http.request(opts, (res) => {
      res.resume();
      res.on('end', () =>
        resolve({ status: res.statusCode, cookie: (res.headers['set-cookie'] || [])[0] || '' })
      );
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

test('GET /teacher/question/:qn 學生身分 → 403', async () => {
  const { cookie } = await postStudentLogin({ studentId: 'PGTEST03', group: 1 });
  const { status } = await getWithCookie('/teacher/question/1', cookie);
  assert.strictEqual(status, 403);
});

test('GET /teacher/question/:qn 未登入 → 302 導向 /teacher/login', async () => {
  const { status } = await get('/teacher/question/1');
  assert.strictEqual(status, 302);
});

test('GET /teacher/question/:qn 有教師 Session → 200 text/html', async () => {
  const { cookie } = await postTeacherLogin();
  const { status, contentType } = await getWithCookie('/teacher/question/1', cookie);
  assert.strictEqual(status, 200);
  assert.ok(contentType.includes('text/html'), `content-type 應含 text/html，實際：${contentType}`);
});
