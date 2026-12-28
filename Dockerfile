FROM node:20-alpine
LABEL org.opencontainers.image.source="https://github.com/blureshot/ai-crawler-robots-llms-linter" \
      org.opencontainers.image.description="Offline robots.txt checker for AI crawlers (GPTBot, ClaudeBot, PerplexityBot) and llms.txt linter. CLI." \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json LICENSE ./
COPY bin ./bin
COPY src ./src
COPY examples ./examples
USER node
ENTRYPOINT ["node", "/app/bin/ai-lint.js"]
CMD ["--help"]
