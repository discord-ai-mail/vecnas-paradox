const ALLOWED_REDIRECT_HOSTS = new Set([
  'script.google.com',
  'script.googleusercontent.com',
]);

function validateScriptExecUrl(
  rawUrl: unknown
): { ok: true; url: string } | { ok: false; error: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      ok: false,
      error:
        'Google Drive webhook URL is not configured yet. Open Setup & Scripts -> Endpoints & Keys.',
    };
  }
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid Google Drive webhook URL format.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Google Apps Script webhook URL must start with https://' };
  }
  if (parsed.hostname === 'drive.google.com' || parsed.hostname === 'docs.google.com') {
    return {
      ok: false,
      error:
        'You pasted a Google Drive/Sheets link instead of the deployed Apps Script Web App URL (should end with /exec).',
    };
  }
  if (parsed.hostname !== 'script.google.com') {
    return {
      ok: false,
      error:
        'Webhook URL must point to script.google.com (deployed Apps Script Web App ending in /exec).',
    };
  }
  if (parsed.pathname.endsWith('/dev')) {
    return {
      ok: false,
      error:
        'You pasted a /dev test URL. In Apps Script click Deploy -> New deployment -> Web app and copy the /exec URL.',
    };
  }
  if (parsed.pathname.includes('/edit')) {
    return {
      ok: false,
      error:
        'You pasted the Apps Script editor link. Deploy it as a Web App and paste the /exec URL.',
    };
  }
  const validExecPath = /^\/(?:a\/macros\/[^/]+\/)?macros\/s\/[^/]+\/exec\/?$/.test(
    parsed.pathname
  );
  if (!validExecPath) {
    return {
      ok: false,
      error:
        'URL must be a deployed Apps Script Web App URL (https://script.google.com/macros/s/.../exec).',
    };
  }
  return { ok: true, url: parsed.toString() };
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
    return `Apps Script says: "${errMsg || 'Script function not found'}". Save Code.gs, then Deploy -> Manage deployments -> Edit -> Version: "New version" -> Deploy.`;
  }
  if (lower.includes('authorization is required') || lower.includes('permission')) {
    return `Apps Script needs permission: "${(errMsg || title || plain).slice(0, 140)}". Run authorizeDrive once in Apps Script editor, accept permissions, then Deploy -> New version.`;
  }
  if (lower.includes('sign in') || lower.includes('google accounts') || lower.includes('signin')) {
    return 'Google returned a Sign-In page. Set "Who has access" to "Anyone" and create a New version.';
  }
  const detail = [title, errMsg].filter(Boolean).join(' — ') || plain.slice(0, 160);
  return detail
    ? `Google returned HTML instead of JSON: "${detail.slice(0, 180)}".`
    : 'Google returned an HTML page instead of JSON. Re-deploy Code.gs as Web App ("Execute as: Me", "Who has access: Anyone") using the /exec URL.';
}

async function fetchAppsScript(
  targetUrl: string,
  method: 'GET' | 'POST',
  body?: string
): Promise<{ status: number; text: string; authRedirect?: boolean }> {
  let currentUrl = targetUrl;
  let currentMethod: 'GET' | 'POST' = method;
  let currentBody: string | undefined = body;

  for (let hop = 0; hop < 5; hop++) {
    const res = await fetch(currentUrl, {
      method: currentMethod,
      redirect: 'manual',
      headers:
        currentMethod === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
      body: currentMethod === 'POST' ? currentBody : undefined,
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return { status: res.status, text: '' };
      const nextUrl = new URL(location, currentUrl);
      if (nextUrl.hostname === 'accounts.google.com') {
        return { status: 403, text: '', authRedirect: true };
      }
      if (!ALLOWED_REDIRECT_HOSTS.has(nextUrl.hostname)) {
        return { status: 400, text: `Unexpected redirect host: ${nextUrl.hostname}` };
      }
      currentUrl = nextUrl.toString();
      if (res.status === 301 || res.status === 302 || res.status === 303) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }

    return { status: res.status, text: await res.text() };
  }
  return { status: 508, text: 'Too many redirects from Google Apps Script.' };
}

interface VercelReq {
  method?: string;
  body?: { webhookUrl?: unknown; payload?: unknown };
}

interface VercelRes {
  status: (code: number) => VercelRes;
  json: (data: unknown) => void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed.' });
    return;
  }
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
        error: out.authRedirect
          ? 'Google Apps Script asked for sign-in. Set "Who has access" to "Anyone" and deploy a New version.'
          : out.text.trim().startsWith('<')
            ? extractHtmlDiagnostic(out.text)
            : `Google Apps Script returned status ${out.status}.`,
      });
      return;
    }
    try {
      const json = JSON.parse(out.text) as { ok?: boolean; error?: string };
      if (!json.ok) {
        res.status(200).json({ ok: false, error: json.error || 'Apps Script webhook reported an error.' });
        return;
      }
      res.status(200).json(json);
    } catch {
      res.status(200).json({
        ok: false,
        error: out.text.trim().startsWith('<')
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
}
