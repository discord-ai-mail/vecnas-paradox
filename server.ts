import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const ALLOWED_REDIRECT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function validateScriptExecUrl(rawUrl: unknown): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      ok: false,
      error: 'Google Drive webhook URL is not configured yet. Open Setup & Scripts -> Endpoints & Keys.',
    };
  }
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Invalid Google Drive webhook URL format.',
    };
  }
  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      error: 'Google Apps Script webhook URL must start with https://',
    };
  }
  if (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com') {
    return {
      ok: false,
      error: 'You pasted a Google Drive/Sheets link instead of the deployed Apps Script Web App URL (should end with /exec).',
    };
  }
  if (parsed.hostname !== 'script.google.com') {
    return {
      ok: false,
      error: 'Webhook URL must point to script.google.com (deployed Apps Script Web App ending in /exec).',
    };
  }
  if (parsed.pathname.endsWith('/dev')) {
    return {
      ok: false,
      error: 'You pasted a /dev test URL. In Apps Script click Deploy -> New deployment -> Web app and copy the /exec URL.',
    };
  }
  if (parsed.pathname.includes('/edit')) {
    return {
      ok: false,
      error: 'You pasted the Apps Script editor link. Deploy it as a Web App and paste the /exec URL.',
    };
  }
  const validExecPath = /^\/(?:a\/macros\/[^/]+\/)?macros\/s\/[^/]+\/exec\/?$/.test(parsed.pathname);
  if (!validExecPath) {
    return {
      ok: false,
      error: 'URL must be a deployed Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
    };
  }
  return { ok: true, url: parsed.toString() };
}

async function fetchAppsScript(
  targetUrl: string,
  method: 'GET' | 'POST',
  body?: string
): Promise<{ status: number; text: string; finalUrl: string; authRedirect?: boolean }> {
  let currentUrl = targetUrl;
  let currentMethod: 'GET' | 'POST' = method;
  let currentBody: string | undefined = body;

  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(currentUrl, {
      method: currentMethod,
      redirect: 'manual',
      headers:
        currentMethod === 'POST'
          ? { 'Content-Type': 'text/plain;charset=utf-8' }
          : undefined,
      body: currentMethod === 'POST' ? currentBody : undefined,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        return { status: res.status, text: '', finalUrl: currentUrl };
      }
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, currentUrl);
      } catch {
        return { status: res.status, text: '', finalUrl: currentUrl };
      }
      if (nextUrl.hostname === 'accounts.google.com') {
        return { status: 403, text: '', finalUrl: nextUrl.toString(), authRedirect: true };
      }
      if (!ALLOWED_REDIRECT_HOSTS.has(nextUrl.hostname)) {
        return { status: 400, text: `Unexpected redirect host: ${nextUrl.hostname}`, finalUrl: currentUrl };
      }
      currentUrl = nextUrl.toString();
      // Apps Script 302/303 after POST expects a GET to fetch the JSON response
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }

    const text = await res.text();
    return { status: res.status, text, finalUrl: currentUrl };
  }

  return { status: 508, text: 'Too many redirects from Google Apps Script.', finalUrl: currentUrl };
}

function extractHtmlDiagnostic(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const errMatch = html.match(/class=["'][^"']*errorMessage[^"']*["'][^>]*>([\s\S]*?)<\/[^>]+>/i);
  const errMsg = errMatch
    ? errMatch[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    : '';

  const plain = html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  const lower = `${title} ${errMsg} ${plain}`.toLowerCase();

  if (lower.includes('script function not found')) {
    return `Apps Script says: "${errMsg || 'Script function not found'}". Save Code.gs, then click Deploy -> Manage deployments -> Edit -> Version: "New version" -> Deploy.`;
  }
  if (lower.includes('authorization is required') || lower.includes('permission')) {
    return `Apps Script needs permission: "${(errMsg || title || plain).slice(0, 140)}". Open Apps Script editor, select doPost or authorizeDrive, click Run once, accept Google permissions, then Deploy -> New version.`;
  }
  if (lower.includes('sign in') || lower.includes('google accounts') || lower.includes('signin')) {
    return 'Google returned a Sign-In page. In Apps Script Deploy settings, make sure "Who has access" is set to "Anyone" (NOT "Only myself" or "Anyone in <org>"), then create a New version.';
  }
  if (lower.includes('unable to open the file') || lower.includes('page not found') || lower.includes('sorry')) {
    return `Google error: "${(title || plain).slice(0, 140)}". If you are signed into multiple Google accounts, open Apps Script in an incognito window with one account and re-deploy as a Web App.`;
  }

  const detail = [title, errMsg].filter(Boolean).join(' — ') || plain.slice(0, 160);
  return detail
    ? `Google returned HTML instead of JSON: "${detail.slice(0, 180)}". Check Code.gs is saved, deployed as a Web App (New version, "Execute as: Me", "Who has access: Anyone"), and pasted URL ends in /exec.`
    : 'Google returned an HTML page instead of JSON. Re-deploy Code.gs as Web App (New version, "Execute as: Me", "Who has access: Anyone") using the /exec URL.';
}

function summarizeAppsScriptError(status: number, text: string, authRedirect?: boolean): string {
  if (authRedirect) {
    return 'Google Apps Script asked for sign-in. Re-deploy Code.gs as Web App with "Execute as: Me" and "Who has access: Anyone", then paste the new /exec URL.';
  }
  if (text.trim().startsWith('<')) {
    return extractHtmlDiagnostic(text);
  }
  const plain = text.replace(/\s+/g, ' ').trim();
  const snippet = plain ? ` (${plain.slice(0, 140)})` : '';

  if (status === 400) {
    return `Google Apps Script returned 400 Bad Request${snippet}. Check that Code.gs is deployed as a Web App ("Execute as: Me", "Who has access: Anyone") ending in /exec.`;
  }
  if (status === 401 || status === 403) {
    return `Access denied (${status}) by Google Apps Script. Change "Who has access" to "Anyone" and create a New deployment.`;
  }
  if (status === 404) {
    return 'Apps Script deployment URL not found (404). Make sure you copied the active /exec URL.';
  }
  return `Google Apps Script responded with status ${status}${snippet}.`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16mb' }));

  app.post('/api/drive-test', async (req, res) => {
    const check = validateScriptExecUrl(req.body?.webhookUrl);
    if (!check.ok) {
      res.status(400).json({ ok: false, message: check.error });
      return;
    }
    try {
      const out = await fetchAppsScript(check.url, 'GET');
      if (out.authRedirect || out.status >= 400) {
        res.status(200).json({
          ok: false,
          status: out.status,
          message: summarizeAppsScriptError(out.status, out.text, out.authRedirect),
        });
        return;
      }
      try {
        const json = JSON.parse(out.text);
        if (json?.ok) {
          res.json({
            ok: true,
            folder_url: json.folder_url,
            spreadsheet_url: json.spreadsheet_url,
            message: `Connected! Ready to write to Drive folder "${json.folder || 'Vecnas_Paradox_Responses'}".`,
          });
          return;
        }
        res.json({
          ok: false,
          message: json?.error || 'Apps Script responded, but ok was false.',
        });
      } catch {
        const isHtml = out.text.trim().startsWith('<');
        res.json({
          ok: false,
          message: isHtml
            ? extractHtmlDiagnostic(out.text)
            : 'Unexpected non-JSON response from Apps Script webhook.',
        });
      }
    } catch (err) {
      res.status(200).json({
        ok: false,
        message: err instanceof Error ? err.message : 'Server could not reach Google Apps Script.',
      });
    }
  });

  app.post('/api/drive-sync', async (req, res) => {
    const check = validateScriptExecUrl(req.body?.webhookUrl);
    if (!check.ok) {
      res.status(400).json({ ok: false, error: check.error });
      return;
    }
    const payload = req.body?.payload;
    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ ok: false, error: 'Missing submission payload.' });
      return;
    }
    try {
      const out = await fetchAppsScript(check.url, 'POST', JSON.stringify(payload));
      if (out.authRedirect || out.status >= 400) {
        res.status(200).json({
          ok: false,
          status: out.status,
          error: summarizeAppsScriptError(out.status, out.text, out.authRedirect),
        });
        return;
      }
      try {
        const json = JSON.parse(out.text);
        if (!json?.ok) {
          res.json({ ok: false, error: json?.error || 'Apps Script webhook reported an error.' });
          return;
        }
        res.json(json);
      } catch {
        const isHtml = out.text.trim().startsWith('<');
        res.json({
          ok: false,
          error: isHtml
            ? extractHtmlDiagnostic(out.text)
            : 'Unexpected non-JSON response from Apps Script webhook.',
        });
      }
    } catch (err) {
      res.status(200).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Server could not reach Google Apps Script.',
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
