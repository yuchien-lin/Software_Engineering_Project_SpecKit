const crypto = require('crypto');
const { teacherAccount, teacherPassword, sessionSecret } = require('../config');

// 以 HMAC-SHA256 雜湊後比對，確保兩邊 Buffer 長度相同，防止 timingSafeEqual 長度不等錯誤
function hmac(val) {
  return crypto.createHmac('sha256', sessionSecret).update(val).digest();
}

// 教師帳號密碼驗證，比對失敗回傳 false，不拋出例外
function verifyTeacher(account, password) {
  try {
    const accountMatch = crypto.timingSafeEqual(hmac(account), hmac(teacherAccount));
    const passwordMatch = crypto.timingSafeEqual(hmac(password), hmac(teacherPassword));
    return accountMatch && passwordMatch;
  } catch {
    return false;
  }
}

module.exports = { verifyTeacher };
