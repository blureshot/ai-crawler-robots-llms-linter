'use strict';
// Offline robots.txt (RFC 9309) checker for AI crawlers and llms.txt structure linter.
// No dependencies, works in Node and in the browser (window.AiLint).

const AI_BOTS = [
  { token: 'GPTBot', owner: 'OpenAI', use: 'crawls pages that may be used to train OpenAI models' },
  { token: 'OAI-SearchBot', owner: 'OpenAI', use: 'indexes pages for search results in ChatGPT' },
  { token: 'ClaudeBot', owner: 'Anthropic', use: 'crawls pages that may be used to train Anthropic models' },
  { token: 'PerplexityBot', owner: 'Perplexity', use: 'indexes pages for Perplexity search answers' },
  { token: 'Google-Extended', owner: 'Google', use: 'control token for Gemini model use; it is not a separate crawler, Googlebot does the fetching' },
  { token: 'CCBot', owner: 'Common Crawl', use: 'builds the open Common Crawl corpus that many models are trained on' },
];

// Frequent misspellings and retired names that crawlers do not match.
const LOOKALIKES = {
  'gpt-bot': 'GPTBot', 'gptbot/1.0': 'GPTBot', 'chatgptbot': 'GPTBot', 'openai': 'GPTBot',
  'oai-search-bot': 'OAI-SearchBot', 'oaisearchbot': 'OAI-SearchBot',
  'claude-bot': 'ClaudeBot', 'claude': 'ClaudeBot', 'anthropic': 'ClaudeBot',
  'anthropic-ai': 'ClaudeBot', 'claude-web': 'ClaudeBot',
  'perplexity-bot': 'PerplexityBot', 'perplexity': 'PerplexityBot',
  'google-extended-bot': 'Google-Extended', 'googleextended': 'Google-Extended', 'gemini': 'Google-Extended',
  'ccbot/2.0': 'CCBot', 'commoncrawl': 'CCBot', 'cc-bot': 'CCBot',
};

const KNOWN_FIELDS = new Set(['user-agent', 'allow', 'disallow', 'sitemap', 'crawl-delay', 'host', 'clean-param', 'request-rate', 'visit-time']);

function parseRobots(text) {
  const issues = [];
  const groups = [];
  const sitemaps = [];
  let cur = null;
  let lastWasAgent = false;
  const src = String(text == null ? '' : text);
  if (src.charCodeAt(0) === 0xfeff) issues.push({ level: 'info', line: 1, msg: 'File starts with a UTF-8 BOM. Parsers that follow RFC 9309 skip it, older ones may not.' });
  const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(src).length : src.length;
  if (bytes > 500 * 1024) issues.push({ level: 'warn', line: 0, msg: `File is ${Math.round(bytes / 1024)} KiB. RFC 9309 lets crawlers stop reading after 500 KiB.` });
  src.replace(/^\ufeff/, '').split(/\r\n|\r|\n/).forEach((raw, i) => {
    const line = i + 1;
    const body = raw.replace(/#.*$/, '').trim();
    if (!body) return;
    const m = body.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!m) { issues.push({ level: 'error', line, msg: `Cannot parse "${body}". Expected "field: value".` }); return; }
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (!KNOWN_FIELDS.has(field)) {
      const hint = field === 'noindex' ? ' Noindex in robots.txt is not supported by major crawlers.' : '';
      issues.push({ level: 'warn', line, msg: `Unknown field "${m[1]}".${hint}` });
      lastWasAgent = false;
      return;
    }
    if (field === 'sitemap') {
      if (!/^https?:\/\//i.test(value)) issues.push({ level: 'warn', line, msg: `Sitemap "${value}" should be an absolute URL.` });
      sitemaps.push(value);
      return;
    }
    if (field === 'user-agent') {
      if (!lastWasAgent || !cur) { cur = { agents: [], rules: [], line, crawlDelay: null }; groups.push(cur); }
      if (!value) issues.push({ level: 'error', line, msg: 'Empty User-agent value.' });
      else {
        cur.agents.push(value);
        const hint = LOOKALIKES[value.toLowerCase()];
        if (hint) issues.push({ level: 'warn', line, msg: `User-agent "${value}" does not match any current crawler token. Did you mean "${hint}"?` });
      }
      lastWasAgent = true;
      return;
    }
    lastWasAgent = false;
    if (!cur) { issues.push({ level: 'error', line, msg: `"${m[1]}" appears before any User-agent line and is ignored.` }); return; }
    if (field === 'allow' || field === 'disallow') {
      if (value && !value.startsWith('/') && !value.startsWith('*')) issues.push({ level: 'warn', line, msg: `Path "${value}" should start with "/".` });
      cur.rules.push({ type: field, path: value, line });
    } else if (field === 'crawl-delay') {
      cur.crawlDelay = value;
    }
  });
  groups.forEach((g) => { if (!g.rules.length) issues.push({ level: 'info', line: g.line, msg: `Group for ${g.agents.join(', ') || '?'} has no rules, so everything is allowed for it.` }); });
  return { groups, sitemaps, issues };
}

function escapeRx(s) { return s.replace(/[.+?^{}()|[\]\\]/g, '\\$&'); }

// Match length per RFC 9309: the number of octets in the rule path.
function ruleMatches(rulePath, path) {
  if (rulePath === '') return false;
  let p = rulePath;
  let anchored = false;
  if (p.endsWith('$')) { anchored = true; p = p.slice(0, -1); }
  const rx = new RegExp('^' + p.split('*').map(escapeRx).join('.*') + (anchored ? '$' : ''));
  return rx.test(path);
}

function normPath(path) {
  let p = String(path || '/');
  if (/^https?:\/\//i.test(p)) { const u = p.replace(/^https?:\/\/[^/]*/i, ''); p = u || '/'; }
  if (!p.startsWith('/')) p = '/' + p;
  return p;
}

function groupsFor(parsed, token) {
  const t = token.toLowerCase();
  const exact = parsed.groups.filter((g) => g.agents.some((a) => a.toLowerCase() === t));
  if (exact.length) return { kind: 'specific', groups: exact };
  const star = parsed.groups.filter((g) => g.agents.some((a) => a === '*'));
  if (star.length) return { kind: 'wildcard', groups: star };
  return { kind: 'none', groups: [] };
}

function decide(parsed, token, path) {
  const sel = groupsFor(parsed, token);
  const p = normPath(path);
  if (p === '/robots.txt') return { allowed: true, rule: null, kind: sel.kind };
  let best = null;
  sel.groups.forEach((g) => g.rules.forEach((r) => {
    if (!ruleMatches(r.path, p)) return;
    const len = r.path.length;
    if (!best || len > best.path.length || (len === best.path.length && r.type === 'allow' && best.type === 'disallow')) best = r;
  }));
  return { allowed: !best || best.type === 'allow', rule: best, kind: sel.kind };
}

function lintRobots(text, opts) {
  const paths = (opts && opts.paths && opts.paths.length ? opts.paths : ['/']).map(normPath);
  const parsed = parseRobots(text);
  const bots = AI_BOTS.map((b) => {
    const sel = groupsFor(parsed, b.token);
    const results = paths.map((p) => {
      const d = decide(parsed, b.token, p);
      return { path: p, allowed: d.allowed, rule: d.rule ? `${d.rule.type === 'allow' ? 'Allow' : 'Disallow'}: ${d.rule.path} (line ${d.rule.line})` : null };
    });
    if (sel.groups.length > 1) parsed.issues.push({ level: 'info', line: sel.groups[1].line, msg: `${sel.kind === 'specific' ? b.token : '*'} has ${sel.groups.length} groups. RFC 9309 merges them, some older parsers read only the first.` });
    return { token: b.token, owner: b.owner, use: b.use, group: sel.kind, results };
  });
  const seen = new Set();
  const issues = parsed.issues.filter((i) => { const k = i.line + i.msg; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => a.line - b.line);
  const errors = issues.filter((i) => i.level === 'error').length;
  return { bots, issues, sitemaps: parsed.sitemaps, groups: parsed.groups.length, errors };
}

// llms.txt, per the proposal at llmstxt.org: H1 title, optional blockquote summary,
// optional free text, then H2 sections that hold markdown link lists.
function lintLlms(text) {
  const issues = [];
  const lines = String(text == null ? '' : text).replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const sections = [];
  const urls = new Map();
  let title = null;
  let summary = null;
  let h1count = 0;
  let firstContent = null;
  let cur = null;
  let inFence = false;
  let links = 0;
  lines.forEach((raw, i) => {
    const line = i + 1;
    const s = raw.trimEnd();
    if (/^\s*```/.test(s)) { inFence = !inFence; return; }
    if (inFence || !s.trim()) return;
    if (firstContent === null) firstContent = { line, s };
    let m;
    if ((m = s.match(/^#\s+(.+)$/))) {
      h1count++;
      if (h1count === 1) { title = m[1].trim(); if (firstContent.line !== line) issues.push({ level: 'error', line, msg: 'The H1 title must be the first line of the file.' }); }
      else issues.push({ level: 'error', line, msg: 'Only one H1 is allowed. Use "## " for sections.' });
      return;
    }
    if ((m = s.match(/^##\s+(.+)$/))) {
      cur = { name: m[1].trim(), line, links: 0, other: 0 };
      if (sections.some((x) => x.name.toLowerCase() === cur.name.toLowerCase())) issues.push({ level: 'warn', line, msg: `Section "${cur.name}" appears twice.` });
      sections.push(cur);
      return;
    }
    if ((m = s.match(/^(#{3,6})\s+/))) {
      issues.push({ level: 'info', line, msg: `Heading level ${m[1].length} is not part of the llms.txt structure. Tools usually read only H1 and H2.` });
      return;
    }
    if (/^#/.test(s)) { issues.push({ level: 'warn', line, msg: 'Heading needs a space after "#".' }); return; }
    if (/^>\s?/.test(s)) {
      if (!cur && summary === null && title !== null) summary = s.replace(/^>\s?/, '').trim();
      else if (cur) issues.push({ level: 'info', line, msg: 'Blockquote inside a section. The summary blockquote belongs right after the H1.' });
      return;
    }
    if (title === null && h1count === 0) { issues.push({ level: 'error', line, msg: 'Content before the H1 title.' }); return; }
    const item = s.match(/^\s*[-*+]\s+(.*)$/);
    if (cur) {
      if (!item) { cur.other++; return; }
      const lk = item[1].match(/^\[([^\]]*)\]\(([^)\s]*)\)(.*)$/);
      if (!lk) { issues.push({ level: 'warn', line, msg: 'List item is not a markdown link. Expected "- [name](url): notes".' }); cur.other++; return; }
      const [, name, url, rest] = lk;
      cur.links++; links++;
      if (!name.trim()) issues.push({ level: 'error', line, msg: 'Link has no text.' });
      if (!url) issues.push({ level: 'error', line, msg: 'Link has no URL.' });
      else if (/^http:\/\//i.test(url)) issues.push({ level: 'warn', line, msg: `Link ${url} uses http. Prefer https.` });
      else if (!/^https:\/\//i.test(url)) issues.push({ level: 'warn', line, msg: `Link "${url}" is relative. Absolute URLs are safer for tools that read the file alone.` });
      if (rest.trim() && !/^\s*:\s*\S/.test(rest)) issues.push({ level: 'info', line, msg: 'Notes after a link are usually written as ": notes".' });
      if (url) {
        if (urls.has(url)) issues.push({ level: 'warn', line, msg: `Duplicate link ${url} (first on line ${urls.get(url)}).` });
        else urls.set(url, line);
      }
    }
  });
  if (inFence) issues.push({ level: 'warn', line: lines.length, msg: 'Code fence is not closed.' });
  if (h1count === 0) issues.push({ level: 'error', line: 1, msg: 'Missing H1 title ("# Project name"). It is the only required part.' });
  if (title !== null && summary === null) issues.push({ level: 'warn', line: 2, msg: 'No blockquote summary ("> one or two sentences") after the H1.' });
  if (title !== null && !sections.length) issues.push({ level: 'warn', line: lines.length, msg: 'No H2 sections with links.' });
  sections.forEach((sec) => { if (!sec.links) issues.push({ level: 'warn', line: sec.line, msg: `Section "${sec.name}" has no links.` }); });
  const opt = sections.findIndex((x) => x.name.toLowerCase() === 'optional');
  if (opt !== -1 && opt !== sections.length - 1) issues.push({ level: 'info', line: sections[opt].line, msg: 'The "Optional" section is meant to be the last one: tools may skip it when context is short.' });
  issues.sort((a, b) => a.line - b.line);
  return {
    title, summary,
    sections: sections.map((x) => ({ name: x.name, line: x.line, links: x.links })),
    links, issues, errors: issues.filter((x) => x.level === 'error').length,
  };
}

const api = { AI_BOTS, parseRobots, ruleMatches, decide, lintRobots, lintLlms };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
if (typeof window !== 'undefined') window.AiLint = api;
