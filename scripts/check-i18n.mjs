#!/usr/bin/env node
/**
 * CI guard against un-internationalized hardcoded CJK strings leaking into
 * English-first UI, game engine, layout/page, and poster exporter files.
 *
 * Scans:
 *   - src/components/**
 *   - src/game/**
 *   - src/app/layout.tsx
 *   - src/app/page.tsx
 *   - src/utils/exportPoster.ts
 *
 * Allowed (not flagged):
 *   - Comments (line comments, block comments, JSX comments)
 *   - `pickL(..., ..., '...')` / `pickL('...', '...')` bilingual calls
 *   - Explicit `*Zh` / `'zh-CN'` keys and `isZh` / `isEn` / `locale === 'zh-CN'` branches
 *   - Regex literals (e.g. CJK character-class or Chinese voice-command matchers)
 *   - Lines tagged with `i18n-ignore`
 */

import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const SCAN_TARGETS = [
  'src/components',
  'src/game',
  'src/app/layout.tsx',
  'src/app/page.tsx',
  'src/utils/exportPoster.ts',
];

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff]/;

const ZH_PROPERTY_RE =
  /(?:\b(?:[a-zA-Z0-9_]*Zh|zh|zhQuote|zhText|zhLabel|zhTitle|zhDesc|voiceAliasesZh|bubbleTextZh|quoteSnippetZh)\s*:|\.[a-zA-Z0-9_]*Zh\s*=)/;
const ZH_LOCALE_KEY_RE = /['"]zh-CN['"]\s*:/;
const LOCALE_TERNARY_RE =
  /\b(?:isEn|isZh|isChinese|isEnglish)\b|(?:locale|language)\s*(?:===|!==)\s*['"](?:zh-CN|en-US)['"]/;
const REGEX_LITERAL_WITH_CJK_RE = /\/(?:\\.|[^/\n\\])*[\u3400-\u4dbf\u4e00-\u9fff](?:\\.|[^/\n\\])*\/[gimsuy]*/g;

function collectFiles(targetRel) {
  const full = path.join(ROOT, targetRel);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];

  const out = [];
  const stack = [full];
  while (stack.length > 0) {
    const dir = stack.pop();
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const next = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === '__tests__' || entry.name === 'node_modules') {
          continue;
        }
        stack.push(next);
      } else if (/\.(ts|tsx|js|jsx|mjs)$/.test(entry.name)) {
        if (!entry.name.endsWith('.test.ts') && !entry.name.endsWith('.test.tsx')) {
          out.push(next);
        }
      }
    }
  }
  return out.sort();
}

/**
 * Replaces comments with spaces while keeping exact newline positions so
 * line numbers remain 1-to-1 with the original source file.
 * Also records line numbers that contain an `i18n-ignore` pragma.
 */
function stripCommentsPreservingLines(source) {
  const ignoredLines = new Set();
  const out = [];
  let line = 1;
  let i = 0;
  const len = source.length;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  while (i < len) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '\n') {
      line += 1;
      inSingle = false;
      inDouble = false;
      out.push('\n');
      i += 1;
      continue;
    }

    if (inSingle) {
      out.push(ch);
      if (ch === '\\' && i + 1 < len) {
        out.push(next);
        i += 2;
        continue;
      }
      if (ch === "'") inSingle = false;
      i += 1;
      continue;
    }

    if (inDouble) {
      out.push(ch);
      if (ch === '\\' && i + 1 < len) {
        out.push(next);
        i += 2;
        continue;
      }
      if (ch === '"') inDouble = false;
      i += 1;
      continue;
    }

    if (inTemplate) {
      out.push(ch);
      if (ch === '\\' && i + 1 < len) {
        out.push(next);
        i += 2;
        continue;
      }
      if (ch === '`') inTemplate = false;
      i += 1;
      continue;
    }

    // Line comment
    if (ch === '/' && next === '/') {
      const start = i;
      while (i < len && source[i] !== '\n') {
        out.push(' ');
        i += 1;
      }
      if (source.slice(start, i).includes('i18n-ignore')) {
        ignoredLines.add(line);
        ignoredLines.add(line + 1);
      }
      continue;
    }

    // Block comment
    if (ch === '/' && next === '*') {
      const start = i;
      const startLine = line;
      out.push(' ', ' ');
      i += 2;
      while (i < len && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') {
          line += 1;
          out.push('\n');
        } else {
          out.push(' ');
        }
        i += 1;
      }
      if (i < len) {
        out.push(' ', ' ');
        i += 2;
      }
      if (source.slice(start, i).includes('i18n-ignore')) {
        for (let l = startLine; l <= line + 1; l++) {
          ignoredLines.add(l);
        }
      }
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;

    out.push(ch);
    i += 1;
  }

  return { stripped: out.join(''), ignoredLines };
}

/**
 * Masks the arguments inside `pickL(...)` calls (preserving newlines) so
 * intentional Chinese arguments passed to `pickL(locale, en, zh)` or
 * `pickL(en, zh)` are never flagged as leaks.
 */
function maskPickLCalls(source) {
  const chars = Array.from(source);
  const re = /\bpickL\s*\(/g;
  let match;

  while ((match = re.exec(source)) !== null) {
    let idx = match.index + match[0].length;
    let depth = 1;
    let quote = null;

    while (idx < source.length && depth > 0) {
      const ch = source[idx];
      if (quote) {
        if (ch === '\\') {
          idx += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === "'" || ch === '"' || ch === '`') {
          quote = ch;
        } else if (ch === '(') {
          depth += 1;
        } else if (ch === ')') {
          depth -= 1;
          if (depth === 0) break;
        }
      }
      if (chars[idx] !== '\n') {
        chars[idx] = ' ';
      }
      idx += 1;
    }
  }

  return chars.join('');
}

export function scanSourceForCjkLeaks(source, fileLabel = '<memory>') {
  const { stripped, ignoredLines } = stripCommentsPreservingLines(source);
  const masked = maskPickLCalls(stripped);
  const lines = masked.split('\n');
  const origLines = source.split('\n');
  const violations = [];

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    if (ignoredLines.has(lineNo)) continue;

    let candidate = lines[idx];
    if (!CJK_RE.test(candidate)) continue;

    // Ignore regex literals that intentionally match CJK characters / voice commands
    candidate = candidate.replace(REGEX_LITERAL_WITH_CJK_RE, ' ');
    if (!CJK_RE.test(candidate)) continue;

    // Ignore explicit *Zh properties and 'zh-CN' keyed records
    if (ZH_PROPERTY_RE.test(candidate) || ZH_LOCALE_KEY_RE.test(candidate)) {
      continue;
    }

    // Ignore explicit locale ternaries on the same or immediately preceding 3 lines
    const windowStart = Math.max(0, idx - 3);
    const contextWindow = lines.slice(windowStart, idx + 1).join('\n');
    const isTernaryBranch =
      (candidate.includes(':') || candidate.includes('?')) &&
      LOCALE_TERNARY_RE.test(contextWindow);
    if (isTernaryBranch) continue;

    violations.push({
      file: fileLabel,
      line: lineNo,
      text: origLines[idx].trim().slice(0, 140),
    });
  }

  return violations;
}

function main() {
  const files = SCAN_TARGETS.flatMap(collectFiles);
  const allViolations = [];

  for (const absPath of files) {
    const relPath = path.relative(ROOT, absPath);
    const src = fs.readFileSync(absPath, 'utf8');
    const hits = scanSourceForCjkLeaks(src, relPath);
    allViolations.push(...hits);
  }

  if (allViolations.length === 0) {
    console.log(
      `[check:i18n] OK — scanned ${files.length} files, 0 hardcoded CJK leaks found.`
    );
    process.exit(0);
  }

  const byFile = new Map();
  for (const v of allViolations) {
    const list = byFile.get(v.file) ?? [];
    list.push(v);
    byFile.set(v.file, list);
  }

  console.error(
    `[check:i18n] Found ${allViolations.length} hardcoded CJK leak(s) across ${byFile.size} file(s):`
  );
  for (const [file, list] of byFile.entries()) {
    console.error(`\n  ${file} (${list.length})`);
    for (const v of list.slice(0, 15)) {
      console.error(`    L${v.line}: ${v.text}`);
    }
    if (list.length > 15) {
      console.error(`    ... and ${list.length - 15} more`);
    }
  }
  console.error(
    '\nWrap user-facing strings with t(...) or pickL(locale, en, zh) before shipping.'
  );
  process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
