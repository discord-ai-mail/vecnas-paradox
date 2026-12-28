import type { QuestionType, RoundQuestion } from '../types/event';

export type ParsedQuestionDraft = Omit<RoundQuestion, 'id' | 'round_id' | 'order_index'>;

export interface QuestionParseResult {
  format: 'json' | 'tson' | 'csv' | 'txt';
  questions: ParsedQuestionDraft[];
  warnings: string[];
}

const VALID_TYPES: QuestionType[] = ['mcq', 'short_text', 'long_text', 'cipher', 'file_upload'];

function normalizeQuestionType(raw: unknown, hasOptions: boolean): QuestionType {
  const s = String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (VALID_TYPES.includes(s as QuestionType)) {
    return s as QuestionType;
  }
  if (s === 'multiple_choice' || s === 'choice' || s === 'radio' || s === 'select') return 'mcq';
  if (s === 'short' || s === 'text' || s === 'input' || s === 'string') return 'short_text';
  if (s === 'long' || s === 'essay' || s === 'paragraph' || s === 'textarea' || s === 'code') {
    return 'long_text';
  }
  if (s === 'code_cipher' || s === 'puzzle' || s === 'flag' || s === 'key') return 'cipher';
  if (s === 'file' || s === 'upload' || s === 'attachment' || s === 'docx' || s === 'pdf') {
    return 'file_upload';
  }
  return hasOptions ? 'mcq' : 'short_text';
}

function normalizeOptions(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    const delimiter = raw.includes('|') ? '|' : raw.includes(';') ? ';' : ',';
    return raw
      .split(delimiter)
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

function normalizeBoolean(raw: unknown, defaultValue = true): boolean {
  if (typeof raw === 'boolean') return raw;
  if (raw == null || raw === '') return defaultValue;
  const s = String(raw).trim().toLowerCase();
  if (['false', '0', 'no', 'n', 'optional', 'off'].includes(s)) return false;
  if (['true', '1', 'yes', 'y', 'required', 'on'].includes(s)) return true;
  return defaultValue;
}

function coerceQuestionObject(
  raw: Record<string, unknown>,
  idx: number,
  warnings: string[]
): ParsedQuestionDraft | null {
  const prompt = String(
    raw.prompt ?? raw.question ?? raw.title ?? raw.text ?? raw.q ?? ''
  ).trim();

  if (!prompt) {
    warnings.push(`Skipped item #${idx + 1}: missing prompt/question text.`);
    return null;
  }

  const options = normalizeOptions(raw.options ?? raw.choices ?? raw.answers);
  const question_type = normalizeQuestionType(
    raw.question_type ?? raw.type ?? raw.kind,
    options.length > 0
  );

  const rawPoints = Number(raw.points ?? raw.score ?? raw.marks ?? 10);
  const points = Number.isFinite(rawPoints) && rawPoints >= 0 ? Math.round(rawPoints) : 10;

  let is_required = true;
  if (raw.is_required !== undefined) {
    is_required = normalizeBoolean(raw.is_required, true);
  } else if (raw.required !== undefined) {
    is_required = normalizeBoolean(raw.required, true);
  } else if (raw.optional !== undefined) {
    is_required = !normalizeBoolean(raw.optional, false);
  }

  if (question_type === 'mcq' && options.length < 2) {
    warnings.push(
      `Question #${idx + 1} ("${prompt.slice(0, 40)}") is MCQ but has fewer than 2 options.`
    );
  }

  return {
    question_type,
    prompt,
    options: question_type === 'mcq' ? options : [],
    points,
    is_required,
  };
}

/**
 * Safely converts TSON (TypeScript/JSON-like object notation with comments,
 * trailing commas, single quotes, or unquoted object keys) to strict JSON
 * without ever using eval() or new Function().
 */
function tsonToJson(source: string): string {
  let s = source.trim();
  // Strip BOM
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  // Strip common TS wrapper statements like `export default ...`, `const questions = ...`
  s = s.replace(/^\s*export\s+default\s+/i, '');
  s = s.replace(/^\s*(?:export\s+)?(?:const|let|var)\s+[A-Za-z_$][\w$]*\s*(?::[^=]+)?=\s*/, '');
  s = s.replace(/\s+as\s+const\s*;?\s*$/i, '');
  s = s.replace(/;\s*$/, '');

  // Strip comments and normalize single-quoted strings in a single scan
  let out = '';
  let i = 0;
  const len = s.length;

  while (i < len) {
    const ch = s[i];
    const next = s[i + 1];

    // Double-quoted string: copy verbatim
    if (ch === '"') {
      out += ch;
      i += 1;
      while (i < len) {
        const c = s[i];
        out += c;
        if (c === '\\' && i + 1 < len) {
          out += s[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === '"') break;
      }
      continue;
    }

    // Single-quoted string -> double-quoted JSON string
    if (ch === "'") {
      out += '"';
      i += 1;
      while (i < len) {
        const c = s[i];
        if (c === '\\' && i + 1 < len) {
          const esc = s[i + 1];
          out += esc === "'" ? "'" : `\\${esc}`;
          i += 2;
          continue;
        }
        if (c === '"') {
          out += '\\"';
          i += 1;
          continue;
        }
        if (c === '\n') {
          out += '\\n';
          i += 1;
          continue;
        }
        if (c === '\r') {
          i += 1;
          continue;
        }
        i += 1;
        if (c === "'") break;
        out += c;
      }
      out += '"';
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < len && s[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(s[i] === '*' && s[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    out += ch;
    i += 1;
  }

  // Quote unquoted object keys outside strings (scan carefully so URLs/strings stay untouched)
  let keyed = '';
  i = 0;
  while (i < out.length) {
    const ch = out[i];
    if (ch === '"') {
      keyed += ch;
      i += 1;
      while (i < out.length) {
        const c = out[i];
        keyed += c;
        if (c === '\\' && i + 1 < out.length) {
          keyed += out[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === '"') break;
      }
      continue;
    }
    if (ch === '{' || ch === ',') {
      keyed += ch;
      i += 1;
      // Preserve whitespace
      let ws = '';
      while (i < out.length && /\s/.test(out[i])) {
        ws += out[i];
        i += 1;
      }
      keyed += ws;
      // Check for unquoted identifier followed by ':'
      const rest = out.slice(i);
      const keyMatch = rest.match(/^([A-Za-z_$][A-Za-z0-9_$-]*)(\s*):/);
      if (keyMatch) {
        keyed += `"${keyMatch[1]}"${keyMatch[2]}:`;
        i += keyMatch[0].length;
        continue;
      }
      continue;
    }
    keyed += ch;
    i += 1;
  }

  // Remove trailing commas before } or ] outside strings
  let cleaned = '';
  i = 0;
  while (i < keyed.length) {
    const ch = keyed[i];
    if (ch === '"') {
      cleaned += ch;
      i += 1;
      while (i < keyed.length) {
        const c = keyed[i];
        cleaned += c;
        if (c === '\\' && i + 1 < keyed.length) {
          cleaned += keyed[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (c === '"') break;
      }
      continue;
    }
    if (ch === ',') {
      let j = i + 1;
      while (j < keyed.length && /\s/.test(keyed[j])) j += 1;
      if (keyed[j] === '}' || keyed[j] === ']') {
        i += 1;
        continue;
      }
    }
    cleaned += ch;
    i += 1;
  }

  return cleaned.trim();
}

function parseJsonOrTson(
  content: string,
  format: 'json' | 'tson'
): QuestionParseResult {
  const warnings: string[] = [];
  const prepared = format === 'tson' ? tsonToJson(content) : content.replace(/^\uFEFF/, '').trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(prepared);
  } catch (err) {
    throw new Error(
      `Invalid ${format.toUpperCase()} syntax: ${err instanceof Error ? err.message : 'Unable to parse file.'}`
    );
  }

  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : null;

  if (!list) {
    throw new Error(
      `${format.toUpperCase()} must be an array of question objects or an object with a "questions" array.`
    );
  }

  const questions: ParsedQuestionDraft[] = [];
  list.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      warnings.push(`Skipped item #${idx + 1}: not an object.`);
      return;
    }
    const q = coerceQuestionObject(entry as Record<string, unknown>, idx, warnings);
    if (q) questions.push(q);
  });

  return { format, questions, warnings };
}

function parseCsvRows(content: string): string[][] {
  const text = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim().length > 0));
}

function parseCsv(content: string): QuestionParseResult {
  const warnings: string[] = [];
  const rows = parseCsvRows(content);
  if (rows.length === 0) {
    throw new Error('CSV file is empty.');
  }

  const firstRowLower = rows[0].map((c) => c.trim().toLowerCase());
  const looksLikeHeader = firstRowLower.some((h) =>
    ['prompt', 'question', 'type', 'question_type', 'options', 'points', 'required'].includes(h)
  );

  const questions: ParsedQuestionDraft[] = [];

  if (looksLikeHeader) {
    const headers = firstRowLower;
    for (let r = 1; r < rows.length; r += 1) {
      const obj: Record<string, unknown> = {};
      headers.forEach((h, cIdx) => {
        obj[h] = rows[r][cIdx] ?? '';
      });
      const q = coerceQuestionObject(obj, r - 1, warnings);
      if (q) questions.push(q);
    }
  } else {
    // Positional fallback: prompt, type, options (| separated), points, required
    for (let r = 0; r < rows.length; r += 1) {
      const [prompt = '', type = '', options = '', points = '10', required = 'true'] = rows[r];
      const q = coerceQuestionObject(
        { prompt, type, options, points, required },
        r,
        warnings
      );
      if (q) questions.push(q);
    }
  }

  return { format: 'csv', questions, warnings };
}

function parseTxt(content: string): QuestionParseResult {
  const warnings: string[] = [];
  const cleaned = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trim();
  if (!cleaned) {
    throw new Error('TXT file is empty.');
  }

  // Split blocks by blank lines, or if no blank lines exist, split by Q1./1. prefixes
  let blocks = cleaned
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length === 1) {
    const lines = blocks[0].split('\n').map((l) => l.trim()).filter(Boolean);
    const hasPrefixedQuestions = lines.filter((l) => /^(?:Q\d+|\d+)[).:\-]\s+/i.test(l)).length > 1;
    const hasOptions = lines.some((l) => /^[A-F][).]\s+/i.test(l));
    if (hasPrefixedQuestions && !hasOptions) {
      blocks = lines;
    } else if (hasPrefixedQuestions && hasOptions) {
      const regrouped: string[] = [];
      for (const line of lines) {
        if (/^(?:Q\d+|\d+)[).:\-]\s+/i.test(line)) {
          regrouped.push(line);
        } else if (regrouped.length > 0) {
          regrouped[regrouped.length - 1] += `\n${line}`;
        } else {
          regrouped.push(line);
        }
      }
      blocks = regrouped;
    }
  }

  const questions: ParsedQuestionDraft[] = [];

  blocks.forEach((block, idx) => {
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && !l.startsWith('//'));
    if (lines.length === 0) return;

    let explicitType: string | undefined;
    let points = 10;
    let isRequired = true;
    const options: string[] = [];
    const promptLines: string[] = [];

    for (const rawLine of lines) {
      let line = rawLine;

      // Key: value metadata lines
      const typeMeta = line.match(/^(?:type|kind)\s*[:=]\s*(.+)$/i);
      if (typeMeta) {
        explicitType = typeMeta[1].trim();
        continue;
      }
      const ptsMeta = line.match(/^(?:points|marks|score)\s*[:=]\s*(\d+)/i);
      if (ptsMeta) {
        points = Number(ptsMeta[1]);
        continue;
      }
      const reqMeta = line.match(/^required\s*[:=]\s*(.+)$/i);
      if (reqMeta) {
        isRequired = normalizeBoolean(reqMeta[1], true);
        continue;
      }
      const optListMeta = line.match(/^options\s*[:=]\s*(.+)$/i);
      if (optListMeta) {
        options.push(...normalizeOptions(optListMeta[1]));
        continue;
      }

      // Option line like A) Foo, B. Bar, - Foo
      const optionMatch = line.match(/^(?:[A-F][).:]|-\s|\*\s)\s*(.+)$/);
      if (optionMatch && promptLines.length > 0 && !/^(?:Q\d+|\d+)[).:]/.test(line)) {
        options.push(optionMatch[1].trim());
        continue;
      }

      // Inline bracket tags like [type: file_upload] [points: 25] [optional]
      line = line.replace(/\[([^\]]+)\]/g, (_full, inner: string) => {
        const tag = inner.trim();
        const tMatch = tag.match(/^type\s*[:=]\s*(.+)$/i);
        if (tMatch) {
          explicitType = tMatch[1].trim();
          return '';
        }
        const pMatch = tag.match(/^(?:points|pts|marks)\s*[:=]\s*(\d+)/i);
        if (pMatch) {
          points = Number(pMatch[1]);
          return '';
        }
        if (/^optional$/i.test(tag)) {
          isRequired = false;
          return '';
        }
        if (/^required$/i.test(tag)) {
          isRequired = true;
          return '';
        }
        if (VALID_TYPES.includes(tag.toLowerCase() as QuestionType)) {
          explicitType = tag;
          return '';
        }
        return _full;
      });

      // Strip leading Q1. / 1) / Prompt: prefix on the first prompt line
      if (promptLines.length === 0) {
        line = line.replace(/^(?:prompt|question|q)\s*[:=]\s*/i, '');
        line = line.replace(/^(?:Q\d+|\d+)[).:\-]\s+/i, '');
      }

      if (line.trim()) {
        promptLines.push(line.trim());
      }
    }

    const prompt = promptLines.join(' ').trim();
    if (!prompt) {
      warnings.push(`Skipped block #${idx + 1}: no prompt text found.`);
      return;
    }

    const question_type = normalizeQuestionType(explicitType, options.length > 0);
    questions.push({
      question_type,
      prompt,
      options: question_type === 'mcq' ? options : [],
      points: Number.isFinite(points) && points >= 0 ? points : 10,
      is_required: isRequired,
    });
  });

  return { format: 'txt', questions, warnings };
}

export function parseQuestionsFile(filename: string, content: string): QuestionParseResult {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.json')) return parseJsonOrTson(content, 'json');
  if (lower.endsWith('.tson')) return parseJsonOrTson(content, 'tson');
  if (lower.endsWith('.csv')) return parseCsv(content);
  if (lower.endsWith('.txt') || lower.endsWith('.md')) return parseTxt(content);

  // Auto-detect by content if extension is unknown
  const trimmed = content.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{') || trimmed.startsWith('export default')) {
    try {
      return parseJsonOrTson(content, 'json');
    } catch {
      return parseJsonOrTson(content, 'tson');
    }
  }
  if (trimmed.includes(',') && trimmed.split('\n').length >= 2) {
    return parseCsv(content);
  }
  return parseTxt(content);
}

export const SAMPLE_QUESTION_TEMPLATES: Record<'json' | 'tson' | 'csv' | 'txt', string> = {
  json: JSON.stringify(
    [
      {
        question_type: 'mcq',
        prompt: 'Which HTTP status code indicates a resource was created?',
        options: ['200 OK', '201 Created', '204 No Content', '301 Moved'],
        points: 10,
        is_required: true,
      },
      {
        question_type: 'cipher',
        prompt: 'Decode the Base64 secret: VkVDTkE=',
        points: 20,
        is_required: true,
      },
      {
        question_type: 'file_upload',
        prompt: 'Upload your prototype (.docx, .pdf, .zip, .rar, image) or paste your GitHub link.',
        points: 50,
        is_required: true,
      },
    ],
    null,
    2
  ),
  tson: `// TSON (TypeScript Object Notation) template — supports comments & trailing commas
export default [
  {
    type: 'mcq',
    prompt: 'Which data structure follows FIFO order?',
    options: ['Stack', 'Queue', 'Heap', 'Graph'],
    points: 10,
    required: true,
  },
  {
    type: 'long_text',
    prompt: 'Describe your system architecture and scaling strategy.',
    points: 30,
  },
  {
    type: 'file_upload',
    prompt: 'Attach your final submission (up to 2 GB) or share a GitHub link.',
    points: 50,
  },
] as const;
`,
  csv: `question_type,prompt,options,points,is_required
mcq,"Which protocol secures HTTP traffic?",HTTP|HTTPS|FTP|SMTP,10,true
short_text,"Name the consensus algorithm used by etcd.", ,15,true
file_upload,"Upload your build artifact or pitch deck (DOCX, PDF, ZIP, RAR, PNG).",,40,true
`,
  txt: `1. Which language runs natively inside the browser? [type: mcq] [points: 10]
A) Python
B) JavaScript
C) C++
D) Rust

2. Solve the final cipher phrase from the Hawkins lab log. [type: cipher] [points: 25]

3. Upload your project archive (DOCX, PDF, ZIP, RAR, code, image — up to 2 GB) or GitHub link. [type: file_upload] [points: 50] [optional]
`,
};
