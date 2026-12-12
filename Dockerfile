FROM node:22-alpine

ENV NODE_ENV=production PORT=80
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY server.js data-model.js spool-visuals.js filament-colors.js app.js index.html style.css login.html login.js ./
COPY favicon.ico site.webmanifest ./
COPY assets/ ./assets/

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 80) + '/login.html', {signal: AbortSignal.timeout(4000)}).then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server.js"]
