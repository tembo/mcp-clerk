# The HTTP server as a container: docker build -t mcp-clerk . && docker run -p 3000:3000 mcp-clerk
FROM oven/bun:1.4.2 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src
RUN bun build src/bin/http.ts --target bun --outfile dist/http.js

FROM oven/bun:1.4.2-slim
WORKDIR /app
COPY --from=build /app/dist/http.js ./http.js
ENV PORT=3000
EXPOSE 3000
USER bun
CMD ["bun", "http.js"]
