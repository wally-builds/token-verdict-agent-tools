# For Glama's server checks: starts the stdio MCP server; initialize/tools/list need no network or wallet.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY src ./src
COPY bin ./bin
COPY mcp.json LICENSE README.md ./
ENTRYPOINT ["node", "bin/token-verdict-mcp.js"]
