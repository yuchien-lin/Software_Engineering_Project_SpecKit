const config = require('./config'); // 啟動時驗證環境變數
const express = require('express');
const session = require('express-session');
const { createServer } = require('http');
const { Server } = require('socket.io');
const path = require('path');
const teacherRouter = require('./routes/teacher');
const studentRouter = require('./routes/student');
const questionsRouter = require('./routes/questions');
const settleRouter = require('./routes/settle');
const writeBackRouter = require('./routes/writeBack');
const extrasRouter = require('./routes/extras');
const studentsStore = require('./store/students');
const socketsStore = require('./store/sockets');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);
app.set('io', io);

const sessionStore = new session.MemoryStore();
const sessionMiddleware = session({
  store: sessionStore,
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
app.use(studentRouter);
app.use(questionsRouter);
app.use(settleRouter);
app.use(writeBackRouter);
app.use(extrasRouter);

// Socket.IO 認證中介層：握手時驗證 Session 有效
io.use((socket, next) => {
  const req = socket.request;
  const s = req.session;
  if (s && s.userId && s.role === 'teacher' && Date.now() <= s.expiresAt) {
    socket.data.role = 'teacher';
    socket.data.sessionId = req.sessionID;
    return next();
  }
  if (!s || !s.userId || s.role !== 'student') {
    return next(new Error('未授權'));
  }
  if (Date.now() > s.expiresAt) {
    return next(new Error('未授權'));
  }
  socket.data.studentId = s.userId;
  socket.data.sessionId = req.sessionID;
  return next();
});

// Socket.IO 連線 / 斷線：更新學生連線狀態並維護 sockets Map
io.on('connection', (socket) => {
  if (socket.data.role === 'teacher') {
    socket.join('teacher:room');
    return;
  }
  const { studentId } = socket.data;
  const student = studentsStore.get(studentId);
  if (student) {
    student.connectionStatus = 'waiting';
  }
  socketsStore.set(studentId, socket);

  socket.on('disconnect', () => {
    // 只在 socketsStore 中記錄的仍是此 socket 時才更新狀態，
    // 避免換頁時舊 socket 較晚斷線而蓋掉新頁面的紀錄
    if (socketsStore.get(studentId) === socket) {
      const s = studentsStore.get(studentId);
      if (s) {
        s.connectionStatus = 'offline';
      }
      socketsStore.del(studentId);
    }
  });
});

// 每 60 秒掃描已連線 Socket，對 Session 已過期的學生推播 session:expired 後斷線
setInterval(() => {
  socketsStore.getAll().forEach((socket, studentId) => {
    const sid = socket.data.sessionId;
    if (!sid) return;
    sessionStore.get(sid, (err, sessionData) => {
      if (err || !sessionData || Date.now() > sessionData.expiresAt) {
        socket.emit('session:expired', { reason: '登入已過期，請重新登入' });
        socket.disconnect(true);
        socketsStore.del(studentId);
      }
    });
  });
}, 60 * 1000).unref();

module.exports = { app, io, httpServer, sessionStore };

if (require.main === module) {
  const PORT = 3000;
  httpServer.listen(PORT, () => {
    console.log(`伺服器已啟動：http://localhost:${PORT}`);
  });
}
