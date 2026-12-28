'use strict';
(function () {
  const L = window.AiLint;
  const $ = (id) => document.getElementById(id);
  const ROBOTS = [
    '# Block training crawlers, allow AI search except drafts',
    'User-agent: *', 'Disallow: /admin/', '',
    'User-agent: GPTBot', 'User-agent: CCBot', 'Disallow: /', '',
    'User-agent: OAI-SearchBot', 'User-agent: PerplexityBot', 'Allow: /', 'Disallow: /drafts/', '',
    'User-agent: anthropic-ai', 'Disallow: /', '',
    'Sitemap: https://example.com/sitemap.xml'].join('\n');
  const LLMS = [
    '# Example Project', '',
    '> Example Project is a small open source library for parsing invoices.', '',
    '## Docs', '',
    '- [Quick start](https://example.com/docs/quick-start/): install and parse a first file',
    '- [API reference](/docs/api/)', '',
    '## Optional', '',
    '- [Changelog](https://example.com/changelog/)', '',
    '## Examples', '',
    '- Batch parsing: see the docs'].join('\n');
  const td = (text, cls) => { const c = document.createElement('td'); c.textContent = text; if (cls) c.className = cls; return c; };
  function issues(ul, list) {
    ul.textContent = '';
    if (!list.length) { const li = document.createElement('li'); li.className = 'ok'; li.textContent = 'No issues found.'; ul.appendChild(li); return; }
    list.forEach((i) => {
      const li = document.createElement('li');
      li.className = i.level === 'error' ? 'bad' : i.level === 'warn' ? 'warn' : 'info';
      li.textContent = `${i.level.toUpperCase()} line ${i.line}: ${i.msg}`;
      ul.appendChild(li);
    });
  }
  function runRobots() {
    const paths = $('rpaths').value.split(/\n/).map((s) => s.trim()).filter(Boolean);
    const r = L.lintRobots($('rtxt').value, { paths });
    const tb = $('rtable').tBodies[0]; tb.textContent = '';
    r.bots.forEach((b) => b.results.forEach((x, k) => {
      const tr = document.createElement('tr');
      const name = td(k ? '' : b.token); if (!k) name.title = `${b.owner}: ${b.use}`;
      tr.appendChild(name);
      tr.appendChild(td(k ? '' : b.group === 'specific' ? 'own group' : b.group === 'wildcard' ? '* group' : 'none'));
      tr.appendChild(td(x.path));
      tr.appendChild(td(x.allowed ? 'allowed' : 'blocked', 'st ' + (x.allowed ? 'ok' : 'bad')));
      tr.appendChild(td(x.rule || (b.group === 'none' ? 'no group applies' : 'no matching rule')));
      tb.appendChild(tr);
    }));
    $('rsum').textContent = `${r.groups} group(s), ${r.sitemaps.length} sitemap(s), ${r.errors} error(s)`;
    issues($('rissues'), r.issues);
  }
  function runLlms() {
    const r = L.lintLlms($('ltxt').value);
    $('lTitle').textContent = r.title || 'missing';
    $('lSum').textContent = r.summary ? 'present' : 'missing';
    $('lSec').textContent = r.sections.length;
    $('lLinks').textContent = r.links;
    $('lErr').textContent = r.errors;
    const tb = $('ltable').tBodies[0]; tb.textContent = '';
    r.sections.forEach((s) => { const tr = document.createElement('tr'); tr.appendChild(td(s.name)); tr.appendChild(td(String(s.line))); tr.appendChild(td(String(s.links), 'num')); tb.appendChild(tr); });
    issues($('lissues'), r.issues);
  }
  $('rtxt').value = ROBOTS; $('ltxt').value = LLMS;
  ['rtxt', 'rpaths'].forEach((id) => $(id).addEventListener('input', runRobots));
  $('ltxt').addEventListener('input', runLlms);
  $('rsample').addEventListener('click', () => { $('rtxt').value = ROBOTS; runRobots(); });
  $('rclear').addEventListener('click', () => { $('rtxt').value = ''; runRobots(); });
  $('lsample').addEventListener('click', () => { $('ltxt').value = LLMS; runLlms(); });
  $('lclear').addEventListener('click', () => { $('ltxt').value = ''; runLlms(); });
  runRobots(); runLlms();
})();
