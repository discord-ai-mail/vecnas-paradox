/**
 * Vecna's Paradox (Buildathon) — Google Drive & Sheets Concurrency-Safe Webhook
 *
 * Supports:
 * - Concurrent submissions from 10–15+ teams simultaneously via LockService
 * - Any file format (DOCX, PDF, ZIP, RAR, 7Z, PNG/JPG, code, etc.)
 * - Small files (≤ 3.2 MB) via inline base64 JSON POST
 * - Large files (up to 2 GB) via Google Drive API v3 Resumable Upload Session
 *   (browser uploads directly to Google Drive, bypassing Apps Script/Vercel limits)
 * - Automatic Google Sheet + Drive Folder URL reporting
 *
 * Deployment steps:
 * 1. Open https://script.google.com and open/create your Apps Script project.
 * 2. Paste this entire file into Code.gs and save.
 * 3. Run `authorizeDrive` once inside the editor to grant Drive & Sheets permissions.
 * 4. Click Deploy -> Manage deployments (or New deployment) -> Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone
 * 5. Copy the Web App /exec URL into Setup & Scripts -> Endpoints & Keys.
 */

var ROOT_FOLDER_NAME = 'Vecnas_Paradox_Responses';
var SPREADSHEET_NAME = 'Vecnas_Paradox_Submissions_Buildathon';
var MAX_INLINE_FILE_BYTES = 50 * 1024 * 1024; // Apps Script doPost safety cap for inline base64
var MAX_RESUMABLE_FILE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB direct Drive upload

function getOrCreateFolder_(parent, name) {
  var existing = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (existing.hasNext()) {
    return existing.next();
  }
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

function getOrCreateSpreadsheet_(folder) {
  var files = folder.getFilesByName(SPREADSHEET_NAME);
  if (files.hasNext()) {
    return SpreadsheetApp.open(files.next());
  }
  // Backward-compatible lookup if older sheet name already exists
  var legacy = folder.getFilesByName('Vecnas_Paradox_Submissions_AF2K27');
  if (legacy.hasNext()) {
    return SpreadsheetApp.open(legacy.next());
  }
  var ss = SpreadsheetApp.create(SPREADSHEET_NAME);
  var ssFile = DriveApp.getFileById(ss.getId());
  ssFile.moveTo(folder);
  return ss;
}

function getOrCreateRoundSheet_(ss, roundNumber) {
  var sheetName = roundNumber === 2 ? 'Round 2 Responses' : 'Round 1 Responses';
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    sheet.appendRow([
      'Submitted At',
      'Submission ID',
      'Session ID',
      'Participant Name',
      'Avatar',
      'Escape Status',
      'Time Taken (s)',
      'Answers (Readable)',
      'Answers JSON',
      'File URLs',
      'Speed (s/Q)',
      'External Links'
    ]);
    sheet.getRange(1, 1, 1, 12).setFontWeight('bold');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function stripDataUrlPrefix_(raw) {
  var str = String(raw || '').trim();
  var commaIdx = str.indexOf(',');
  if (str.indexOf('data:') === 0 && commaIdx >= 0) {
    return str.slice(commaIdx + 1).trim();
  }
  return str;
}

function existingSubmissionRowById_(sheet) {
  var map = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return map;
  var values = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    var v = String(values[i][0] || '').trim();
    if (v) map[v] = i + 2;
  }
  return map;
}

function formatReadableAnswers_(answers) {
  if (!answers || typeof answers !== 'object') return '';
  var keys = Object.keys(answers);
  var lines = [];
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    lines.push(k + ': ' + String(answers[k] == null ? '' : answers[k]));
  }
  return lines.join('\n---\n');
}

function formatExternalLinks_(links) {
  if (!links || typeof links !== 'object') return '';
  var keys = Object.keys(links);
  var lines = [];
  for (var i = 0; i < keys.length; i++) {
    var val = String(links[keys[i]] || '').trim();
    if (val) lines.push(val);
  }
  return lines.join('\n');
}

function computeSpeedPerQuestion_(timeTakenSeconds, answers) {
  var count = 0;
  if (answers && typeof answers === 'object') {
    var keys = Object.keys(answers);
    for (var i = 0; i < keys.length; i++) {
      if (String(answers[keys[i]] == null ? '' : answers[keys[i]]).trim()) {
        count++;
      }
    }
  }
  if (count <= 0) return '';
  return Math.round((Number(timeTakenSeconds || 0) / count) * 10) / 10;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Initiates a Google Drive API v3 Resumable Upload session so files up to 2 GB
 * upload directly from the participant browser to Google Drive without hitting
 * Apps Script or serverless body size limits.
 */
function handleInitResumableUpload_(payload) {
  var fileSize = Number(payload.fileSize || 0);
  if (fileSize <= 0 || fileSize > MAX_RESUMABLE_FILE_BYTES) {
    return jsonOut_({
      ok: false,
      error: 'File size must be between 1 byte and 2 GB.'
    });
  }

  var roundNumber = Number(payload.roundNumber) === 2 ? 2 : 1;
  var cleanName = String(payload.fileName || 'submission').replace(/[^a-zA-Z0-9._-]/g, '_');
  var prefix = String(payload.participantName || 'participant').replace(/[^a-zA-Z0-9_-]/g, '_');
  var finalName = prefix + '_' + Date.now() + '_' + cleanName;
  var mimeType = String(payload.mimeType || 'application/octet-stream');

  var rootFolder = getOrCreateFolder_(null, ROOT_FOLDER_NAME);
  var roundFolder = getOrCreateFolder_(rootFolder, 'Round_' + roundNumber + '_Files');

  var token = ScriptApp.getOAuthToken();
  var headers = {
    Authorization: 'Bearer ' + token,
    'Content-Type': 'application/json; charset=UTF-8',
    'X-Upload-Content-Type': mimeType,
    'X-Upload-Content-Length': String(fileSize)
  };
  if (payload.origin) {
    headers['Origin'] = String(payload.origin);
  }

  var res = UrlFetchApp.fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,webViewLink',
    {
      method: 'post',
      headers: headers,
      payload: JSON.stringify({
        name: finalName,
        parents: [roundFolder.getId()]
      }),
      muteHttpExceptions: true
    }
  );

  var code = res.getResponseCode();
  var respHeaders = res.getAllHeaders();
  var uploadUrl = respHeaders['Location'] || respHeaders['location'] || '';

  if (code < 200 || code >= 300 || !uploadUrl) {
    return jsonOut_({
      ok: false,
      error:
        'Could not create Drive resumable session (HTTP ' +
        code +
        '). You can attach a GitHub/Drive link as backup.'
    });
  }

  return jsonOut_({
    ok: true,
    uploadUrl: uploadUrl,
    fileName: finalName,
    folder_url: rootFolder.getUrl()
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  var locked = false;
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);

    // Handle direct 2 GB resumable upload session init
    if (payload && payload.action === 'init_resumable_upload') {
      locked = lock.tryLock(25000);
      return handleInitResumableUpload_(payload);
    }

    // Acquire script lock so 10–15+ concurrent teams never collide on Sheets rows
    locked = lock.tryLock(30000);
    if (!locked) {
      return jsonOut_({
        ok: false,
        retryable: true,
        error: 'Drive sync queue is momentarily busy — automatic retry scheduled.'
      });
    }

    var submissions = Array.isArray(payload.submissions) ? payload.submissions : [payload];
    var rootFolder = getOrCreateFolder_(null, ROOT_FOLDER_NAME);
    var ss = getOrCreateSpreadsheet_(rootFolder);
    var results = [];
    var seenByRound = {};

    for (var i = 0; i < submissions.length; i++) {
      var item = submissions[i] || {};
      var roundNumber = Number(item.round_number) === 2 ? 2 : 1;
      var sheet = getOrCreateRoundSheet_(ss, roundNumber);
      if (!seenByRound[roundNumber]) {
        seenByRound[roundNumber] = existingSubmissionRowById_(sheet);
      }

      var subId = String(item.id || '').trim();
      var roundFolder = getOrCreateFolder_(rootFolder, 'Round_' + roundNumber + '_Files');
      var uploadedUrls = Array.isArray(item.file_urls) ? item.file_urls.slice() : [];
      var existingRow = subId ? seenByRound[roundNumber][subId] : 0;

      // Save any newly attached inline files
      if (Array.isArray(item.files)) {
        for (var f = 0; f < item.files.length; f++) {
          var meta = item.files[f];
          if (!meta || !meta.base64 || !meta.name) continue;
          var cleanName = String(meta.name).replace(/[^a-zA-Z0-9._-]/g, '_');
          var prefix = String(item.participant_name || 'participant').replace(/[^a-zA-Z0-9_-]/g, '_');
          var pureBase64 = stripDataUrlPrefix_(meta.base64);
          var decoded = Utilities.base64Decode(pureBase64);
          if (decoded.length > MAX_INLINE_FILE_BYTES) {
            continue;
          }
          var blob = Utilities.newBlob(
            decoded,
            meta.mimeType || 'application/octet-stream',
            prefix + '_' + Date.now() + '_' + cleanName
          );
          var saved = roundFolder.createFile(blob);
          uploadedUrls.push(saved.getUrl());
        }
      }

      // Deduplicate URLs
      var uniqueUrls = [];
      for (var u = 0; u < uploadedUrls.length; u++) {
        var urlStr = String(uploadedUrls[u] || '').trim();
        if (urlStr && uniqueUrls.indexOf(urlStr) === -1) uniqueUrls.push(urlStr);
      }

      var speedPerQ = computeSpeedPerQuestion_(item.time_taken_seconds, item.answers);
      var extLinks = formatExternalLinks_(item.external_links);

      if (existingRow) {
        // Update file URLs column if a background direct upload just finished
        if (uniqueUrls.length > 0) {
          sheet.getRange(existingRow, 10).setValue(uniqueUrls.join('\n'));
        }
        results.push({
          id: subId,
          synced: true,
          duplicate: true,
          file_urls: uniqueUrls
        });
        continue;
      }

      sheet.appendRow([
        item.submitted_at || new Date().toISOString(),
        subId,
        item.session_id || '',
        item.participant_name || 'Unknown',
        item.avatar_character || '',
        item.escape_status || '',
        Number(item.time_taken_seconds || 0),
        formatReadableAnswers_(item.answers),
        JSON.stringify(item.answers || {}),
        uniqueUrls.join('\n'),
        speedPerQ,
        extLinks
      ]);

      if (subId) seenByRound[roundNumber][subId] = sheet.getLastRow();

      results.push({
        id: subId || null,
        synced: true,
        file_urls: uniqueUrls
      });
    }

    return jsonOut_({
      ok: true,
      spreadsheet_url: ss.getUrl(),
      folder_url: rootFolder.getUrl(),
      results: results
    });
  } catch (err) {
    return jsonOut_({
      ok: false,
      error: String(err && err.message ? err.message : err)
    });
  } finally {
    if (locked) {
      try {
        lock.releaseLock();
      } catch (_ignore) {}
    }
  }
}

function doGet() {
  try {
    var rootFolder = getOrCreateFolder_(null, ROOT_FOLDER_NAME);
    var ss = getOrCreateSpreadsheet_(rootFolder);
    return jsonOut_({
      ok: true,
      service: "Vecna's Paradox Drive Backup Webhook",
      folder: ROOT_FOLDER_NAME,
      folder_url: rootFolder.getUrl(),
      spreadsheet_url: ss.getUrl(),
      max_resumable_bytes: MAX_RESUMABLE_FILE_BYTES
    });
  } catch (err) {
    return jsonOut_({
      ok: true,
      service: "Vecna's Paradox Drive Backup Webhook",
      folder: ROOT_FOLDER_NAME
    });
  }
}

/**
 * Run this function ONCE inside the Apps Script editor (click Run) to grant
 * Google Drive & Sheets permissions before deploying as a Web App.
 */
function authorizeDrive() {
  var folder = getOrCreateFolder_(null, ROOT_FOLDER_NAME);
  var ss = getOrCreateSpreadsheet_(folder);
  Logger.log('Authorized! Folder: ' + folder.getUrl() + ' | Sheet: ' + ss.getUrl());
}
