const { google } = require('googleapis');
const fs = require('fs');
const path = require('path');

function createAuth(keyPath) {
  const resolvedPath = path.resolve(keyPath);
  const keyFile = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  return new google.auth.GoogleAuth({
    credentials: keyFile,
    scopes: [
      'https://www.googleapis.com/auth/drive.readonly',
      'https://www.googleapis.com/auth/spreadsheets.readonly',
    ],
  });
}

function createDriveClient(keyPath) {
  const auth = createAuth(keyPath);
  return google.drive({ version: 'v3', auth });
}

function createSheetsClient(keyPath) {
  const auth = createAuth(keyPath);
  return google.sheets({ version: 'v4', auth });
}

// 固定間隔重試（FR-015：最多重試 2 次，每次等待 2 秒）
async function withRetry(fn, retries = 2, delayMs = 2000) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt < retries) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }
  throw new Error('無法連線至雲端服務，請稍後再試');
}

async function listWorksheets(driveClient, folderId) {
  if (!folderId) {
    throw new Error('尚未設定雲端資料夾，請聯絡系統管理員設定環境變數');
  }
  const result = await withRetry(async () => {
    const res = await driveClient.files.list({
      q: `'${folderId}' in parents and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`,
      fields: 'files(id, name)',
    });
    return res;
  });
  if (result.status === 403) {
    throw new Error('無法讀取雲端資料夾，請確認服務帳戶已取得存取權限');
  }
  const files = result.data.files || [];
  if (files.length === 0) {
    throw new Error('資料夾中沒有可用的學習單');
  }
  return files;
}

module.exports = { createDriveClient, createSheetsClient, withRetry, listWorksheets };
