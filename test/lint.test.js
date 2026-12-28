'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lintRobots, lintLlms, ruleMatches, decide, parseRobots } = require('../src/lint.js');

const bot = (r, t) => r.bots.find((b) => b.token === t);

test('specific group wins over wildcard', () => {
  const r = lintRobots('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /\n');
  assert.equal(bot(r, 'GPTBot').group, 'specific');
  assert.equal(bot(r, 'GPTBot').results[0].allowed, true);
  assert.equal(bot(r, 'ClaudeBot').group, 'wildcard');
  assert.equal(bot(r, 'ClaudeBot').results[0].allowed, false);
});

test('agent matching is case-insensitive and groups can share agents', () => {
  const r = lintRobots('user-agent: gptbot\nUser-Agent: CCBOT\ndisallow: /private/\n', { paths: ['/private/a', '/public'] });
  assert.deepEqual(bot(r, 'GPTBot').results.map((x) => x.allowed), [false, true]);
  assert.deepEqual(bot(r, 'CCBot').results.map((x) => x.allowed), [false, true]);
  assert.equal(bot(r, 'ClaudeBot').group, 'none');
  assert.equal(bot(r, 'ClaudeBot').results[0].allowed, true);
});

test('longest match wins and allow wins a tie', () => {
  const p = parseRobots('User-agent: *\nDisallow: /docs/\nAllow: /docs/public/\nDisallow: /a\nAllow: /a\n');
  assert.equal(decide(p, 'X', '/docs/public/x').allowed, true);
  assert.equal(decide(p, 'X', '/docs/secret').allowed, false);
  assert.equal(decide(p, 'X', '/a').allowed, true);
});

test('wildcards and end anchor', () => {
  assert.equal(ruleMatches('/*.pdf$', '/files/a.pdf'), true);
  assert.equal(ruleMatches('/*.pdf$', '/files/a.pdf?x=1'), false);
  assert.equal(ruleMatches('/*/print', '/blog/post/print'), true);
  assert.equal(ruleMatches('/fish', '/fish.html'), true);
  assert.equal(ruleMatches('/fish$', '/fish.html'), false);
  assert.equal(ruleMatches('', '/anything'), false);
});

test('empty Disallow allows everything and robots.txt is always allowed', () => {
  const p = parseRobots('User-agent: *\nDisallow:\n');
  assert.equal(decide(p, 'GPTBot', '/x').allowed, true);
  const q = parseRobots('User-agent: *\nDisallow: /\n');
  assert.equal(decide(q, 'GPTBot', '/robots.txt').allowed, true);
  assert.equal(decide(q, 'GPTBot', 'https://example.com/page').allowed, false);
});

test('reports lookalike agents, rules before user-agent and unknown fields', () => {
  const r = lintRobots('Disallow: /x\nUser-agent: anthropic-ai\nDisallow: /\nNoindex: /y\nSitemap: /sitemap.xml\n');
  const msgs = r.issues.map((i) => i.msg).join('\n');
  assert.match(msgs, /before any User-agent/);
  assert.match(msgs, /Did you mean "ClaudeBot"/);
  assert.match(msgs, /Noindex in robots.txt is not supported/);
  assert.match(msgs, /absolute URL/);
  assert.equal(r.errors, 1);
});

test('comments and CRLF are handled', () => {
  const r = lintRobots('# hello\r\nUser-agent: PerplexityBot # search\r\nDisallow: /tmp/ # temp\r\n', { paths: ['/tmp/a'] });
  assert.equal(bot(r, 'PerplexityBot').results[0].allowed, false);
  assert.equal(r.issues.length, 0);
});

test('valid llms.txt passes', () => {
  const r = lintLlms('# Name\n\n> Summary line.\n\nSome text.\n\n## Docs\n\n- [A](https://x.test/a): notes\n- [B](https://x.test/b)\n\n## Optional\n\n- [C](https://x.test/c)\n');
  assert.equal(r.title, 'Name');
  assert.equal(r.summary, 'Summary line.');
  assert.equal(r.links, 3);
  assert.equal(r.errors, 0);
  assert.deepEqual(r.issues, []);
});

test('llms.txt structure errors', () => {
  const r = lintLlms('Intro\n# Name\n# Second\n## Empty\ntext only\n## Docs\n- not a link\n- [](https://x.test/a)\n- [A](http://x.test/b)\n- [B](/rel)\n- [C](http://x.test/b)\n');
  const msgs = r.issues.map((i) => i.msg).join('\n');
  assert.match(msgs, /Content before the H1/);
  assert.match(msgs, /Only one H1/);
  assert.match(msgs, /No blockquote summary/);
  assert.match(msgs, /Section "Empty" has no links/);
  assert.match(msgs, /not a markdown link/);
  assert.match(msgs, /Link has no text/);
  assert.match(msgs, /uses http/);
  assert.match(msgs, /relative/);
  assert.match(msgs, /Duplicate link/);
  assert.ok(r.errors >= 3);
});

test('missing H1, Optional not last, code fences ignored', () => {
  assert.match(lintLlms('').issues.map((i) => i.msg).join(), /Missing H1/);
  const r = lintLlms('# N\n> s\n## Optional\n- [a](https://x.test/1)\n## Docs\n```\n## not a heading\n- nope\n```\n- [b](https://x.test/2)\n');
  assert.equal(r.sections.length, 2);
  assert.match(r.issues.map((i) => i.msg).join(), /meant to be the last/);
  assert.equal(r.errors, 0);
});
