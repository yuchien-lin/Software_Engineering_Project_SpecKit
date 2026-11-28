// 驗證學號：不可空白，長度 ≤ 10
function validateStudentId(val) {
  const trimmed = (val || '').trim();
  if (!trimmed) return { ok: false, error: '請輸入學號' };
  if (trimmed.length > 10) return { ok: false, error: '學號長度不可超過 10 個字' };
  return { ok: true };
}

// 驗證組別：必須為正整數（≥ 1）
function validateGroup(val) {
  const num = Number(val);
  if (!Number.isInteger(num) || num < 1) return { ok: false, error: '組別必須為正整數' };
  return { ok: true };
}

// 驗證教師帳號/密碼欄位：兩者均不可空白
function validateTeacherFields(account, password) {
  if (!(account || '').trim() || !(password || '').trim()) {
    return { ok: false, error: '請填寫帳號與密碼' };
  }
  return { ok: true };
}

module.exports = { validateStudentId, validateGroup, validateTeacherFields };
