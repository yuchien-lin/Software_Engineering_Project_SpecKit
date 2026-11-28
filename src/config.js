require('dotenv').config();

const REQUIRED = ['TEACHER_ACCOUNT', 'TEACHER_PASSWORD', 'SESSION_SECRET'];
const missing = REQUIRED.filter((key) => !process.env[key]);

if (missing.length > 0) {
  console.error(`缺少必要的環境變數：${missing.join(', ')}`);
  process.exit(1);
}

module.exports = {
  teacherAccount: process.env.TEACHER_ACCOUNT,
  teacherPassword: process.env.TEACHER_PASSWORD,
  sessionSecret: process.env.SESSION_SECRET,
};
