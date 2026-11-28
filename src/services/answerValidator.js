function validate(entries) {
  for (const entry of entries) {
    if (!entry.text || entry.text.trim().length === 0) {
      return { ok: false, reason: '答案不可空白' };
    }
    if ([...entry.text].length > 300) {
      return { ok: false, reason: '答案不可超過 300 字' };
    }
  }
  return { ok: true };
}

module.exports = { validate };
