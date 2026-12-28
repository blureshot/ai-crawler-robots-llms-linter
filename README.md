# ai-crawler-robots-llms-linter

[![Open in StackBlitz](https://developer.stackblitz.com/img/open_in_stackblitz.svg)](https://stackblitz.com/github/blureshot/ai-crawler-robots-llms-linter)

Homebrew (macOS, Linux): `brew install blureshot/tap/ai-crawler-robots-llms-linter`

Offline checks for two files that decide how AI tools see a website:

- **robots.txt for AI crawlers.** For GPTBot, OAI-SearchBot, ClaudeBot, PerplexityBot, Google-Extended and CCBot it shows which group applies, whether each path you give is allowed or blocked, and which line decided it. Matching follows RFC 9309: case-insensitive product tokens, fallback to `*`, longest match wins, Allow wins a tie, `*` and `$` wildcards.
- **llms.txt structure.** Checks the layout proposed at llmstxt.org: one H1 title, a blockquote summary, H2 sections with `- [name](url): notes` link lists, `Optional` as the last section. Flags links without text, relative or http links, duplicates and sections with no links.

It runs in the browser (nothing is uploaded, the page blocks network requests) and as a Node CLI with no dependencies.

**Web page:** https://blureshot.github.io/ai-crawler-robots-llms-linter/

## CLI

Node 18 or newer.

```sh
git clone https://github.com/blureshot/ai-crawler-robots-llms-linter
cd ai-crawler-robots-llms-linter
node bin/ai-lint.js robots examples/robots.txt --path / --path /drafts/x
node bin/ai-lint.js llms examples/llms.txt
curl -s https://example.com/robots.txt | node bin/ai-lint.js robots - --json
```

Example output for `examples/robots.txt`:

```
GPTBot (OpenAI), own group
  BLOCKED  /  by Disallow: / (line 8)
OAI-SearchBot (OpenAI), own group
  allowed  /  by Allow: / (line 12)
  BLOCKED  /drafts/x  by Disallow: /drafts/ (line 13)
ClaudeBot (Anthropic), falls back to *
  allowed  /  by Allow: / (line 4)

Issues:
  WARN  line 15: User-agent "anthropic-ai" does not match any current crawler token. Did you mean "ClaudeBot"?
```

The exit code is 1 when the file has errors, so the CLI can run in CI.

## Library

```js
const { lintRobots, lintLlms } = require('./src/lint.js');
const r = lintRobots(text, { paths: ['/', '/docs/'] });
r.bots.forEach((b) => console.log(b.token, b.group, b.results));
const l = lintLlms(llmsText);
console.log(l.title, l.sections, l.issues);
```

## What the crawlers are

| Token | Owner | Purpose |
|---|---|---|
| GPTBot | OpenAI | crawls pages that may be used to train OpenAI models |
| OAI-SearchBot | OpenAI | indexes pages for search results in ChatGPT |
| ClaudeBot | Anthropic | crawls pages that may be used to train Anthropic models |
| PerplexityBot | Perplexity | indexes pages for Perplexity search answers |
| Google-Extended | Google | control token for Gemini model use; Googlebot does the fetching, Search is not affected |
| CCBot | Common Crawl | builds the open Common Crawl corpus |

robots.txt is a request to well-behaved crawlers, not access control.

## Docker

Public image (`node:20-alpine`, runs as a non-root user):

```
docker run --rm -i ghcr.io/blureshot/ai-crawler-robots-llms-linter robots - --path /docs/ < robots.txt
docker run --rm -i ghcr.io/blureshot/ai-crawler-robots-llms-linter llms - < llms.txt
docker run --rm ghcr.io/blureshot/ai-crawler-robots-llms-linter robots /app/examples/robots.txt
```

## Tests

```sh
node --test test/*.test.js
```

## Related

If you also need the pages themselves written for Google and AI search, [Abygen](https://abygen.com/?utm_source=github&utm_campaign=llms-robots-lint) writes fact-checked articles and pages for B2B sites.

## License

MIT
