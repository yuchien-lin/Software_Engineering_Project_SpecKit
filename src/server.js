const config = require('./config'); // 啟動時驗證環境變數
const express = require('express');
const session = require('express-session');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const teacherRouter = require('./routes/teacher');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

const sessionMiddleware = session({
  secret: config.sessionSecret,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, maxAge: 24 * 60 * 60 * 1000 },
});

app.use(sessionMiddleware);
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// 將 express-session 中介層共用給 Socket.IO
io.engine.use(sessionMiddleware);

app.use(teacherRouter);

// /student/login 靜態頁面路由（Phase 5 student router 建立後會一併整合）
app.get('/student/login', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'student', 'login.html'));
});

module.exports = { app, io, httpServer };

if (require.main === module) {
  const PORT = 3000;
  httpServer.listen(PORT, () => {
    console.log(`伺服器已啟動：http://localhost:${PORT}`);
  });
}
