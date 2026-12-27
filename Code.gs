/**
 * Vecna's Paradox (AF2K27) — Google Drive & Sheets Backup Webhook
 *
 * Deployment steps:
 * 1. Open https://script.google.com and create a new Apps Script project.
 * 2. Paste this entire file into Code.gs and save.
 * 3. Click Deploy -> New deployment -> Web app.
 *    - Execute as: Me
 *    - Who has access: Anyone (with link)
 * 4. Copy the Web App URL into GDRIVE_WEBHOOK_URL in the Admin Setup Drawer
 *    (or VITE_GDRIVE_WEBHOOK_URL in your deployment environment).
 */

var ROOT_FOLDER_NAME = 'Vecnas_Paradox_Responses';
var SPREADSHEET_NAME = 'Vecnas_Paradox_Submissions_AF2K27';
var MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit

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
      'File URLs'
    ]);
    sheet.getRange(1, 1, 1, 10).setFontWeight('bold');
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

function existingSubmissionIds_(sheet) {
  var ids = {};
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return ids;
  var values = sheet.getRange(2, 2, lastRow - 1, 1).getValues();
  for (var i = 0; i < values.length; i++) {
    var v = String(values[i][0] || '').trim();
    if (v) ids[v] = true;
  }
  return ids;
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

function doPost(e) {
  try {
    var rawBody = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(rawBody);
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
        seenByRound[roundNumber] = existingSubmissionIds_(sheet);
      }

      var subId = String(item.id || '').trim();
      var roundFolder = getOrCreateFolder_(rootFolder, 'Round_' + roundNumber + '_Files');
      var uploadedUrls = Array.isArray(item.file_urls) ? item.file_urls.slice() : [];

      if (subId && seenByRound[roundNumber][subId]) {
        results.push({
          id: subId,
          synced: true,
          duplicate: true,
          file_urls: uploadedUrls
        });
        continue;
      }

      if (Array.isArray(item.files)) {
        for (var f = 0; f < item.files.length; f++) {
          var meta = item.files[f];
          if (!meta || !meta.base64 || !meta.name) continue;
          var cleanName = String(meta.name).replace(/[^a-zA-Z0-9._-]/g, '_');
          var prefix = String(item.participant_name || 'participant').replace(/[^a-zA-Z0-9_-]/g, '_');
          var pureBase64 = stripDataUrlPrefix_(meta.base64);
          var decoded = Utilities.base64Decode(pureBase64);
          if (decoded.length > MAX_FILE_BYTES) {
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
        uploadedUrls.join('\n')
      ]);

      if (subId) seenByRound[roundNumber][subId] = true;

      results.push({
        id: subId || null,
        synced: true,
        file_urls: uploadedUrls
      });
    }

    return ContentService.createTextOutput(
      JSON.stringify({
        ok: true,
        spreadsheet_url: ss.getUrl(),
        folder_url: rootFolder.getUrl(),
        results: results
      })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        ok: false,
        error: String(err && err.message ? err.message : err)
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({
      ok: true,
      service: "Vecna's Paradox Drive Backup Webhook",
      folder: ROOT_FOLDER_NAME
    })
  ).setMimeType(ContentService.MimeType.JSON);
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
