#!/usr/bin/env node
'use strict';
const fs = require('fs');
const { lintRobots, lintLlms } = require('../src/lint.js');

const USAGE = `ai-lint: offline robots.txt check for AI crawlers and llms.txt linter

Usage:
  ai-lint robots <file|-> [--path /some/page] [--path /docs/] [--json]
  ai-lint llms <file|-> [--json]

Exit code 1 when errors are found.`;

const args = process.argv.slice(2);
const cmd = args.shift();
if (!cmd || cmd === '-h' || cmd === '--help' || !['robots', 'llms'].includes(cmd)) { console.log(USAGE); process.exit(cmd ? 0 : 2); }
const json = args.includes('--json');
const paths = [];
let file = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--path') paths.push(args[++i]);
  else if (args[i] !== '--json' && file === null) file = args[i];
}
if (!file) { console.error('No input file. Use "-" for stdin.'); process.exit(2); }
const text = fs.readFileSync(file === '-' ? 0 : file, 'utf8');
const tag = { error: 'ERROR', warn: 'WARN ', info: 'INFO ' };
const issueLines = (issues) => issues.map((i) => `  ${tag[i.level]} line ${i.line}: ${i.msg}`);

if (cmd === 'robots') {
  const r = lintRobots(text, { paths });
  if (json) { console.log(JSON.stringify(r, null, 2)); process.exit(r.errors ? 1 : 0); }
  const out = [`robots.txt: ${r.groups} group(s), ${r.sitemaps.length} sitemap(s)`, ''];
  r.bots.forEach((b) => {
    const via = b.group === 'specific' ? 'own group' : b.group === 'wildcard' ? 'falls back to *' : 'no matching group';
    out.push(`${b.token} (${b.owner}), ${via}`);
    b.results.forEach((x) => out.push(`  ${x.allowed ? 'allowed' : 'BLOCKED'}  ${x.path}${x.rule ? '  by ' + x.rule : ''}`));
  });
  if (r.issues.length) out.push('', 'Issues:', ...issueLines(r.issues));
  console.log(out.join('\n'));
  process.exit(r.errors ? 1 : 0);
} else {
  const r = lintLlms(text);
  if (json) { console.log(JSON.stringify(r, null, 2)); process.exit(r.errors ? 1 : 0); }
  const out = [`llms.txt: title ${r.title ? '"' + r.title + '"' : 'missing'}, summary ${r.summary ? 'present' : 'missing'}, ${r.sections.length} section(s), ${r.links} link(s)`];
  r.sections.forEach((s) => out.push(`  ## ${s.name}: ${s.links} link(s)`));
  out.push(r.issues.length ? '\nIssues:' : '\nNo issues found.', ...issueLines(r.issues));
  console.log(out.join('\n'));
  process.exit(r.errors ? 1 : 0);
}
