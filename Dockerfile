# Build from reviewed source only; never pass database/signing secrets as ARG.
FROM node:22-alpine AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY . .
# Prisma generation (when present) needs a syntactically valid URL, not a DB.
RUN DATABASE_URL=postgresql://127.0.0.1:1/build WASTEPAY_DEPLOYMENT_MODE=audit npm ci --no-audit --no-fund
ENV NODE_ENV=production
ENV WASTEPAY_DEPLOYMENT_MODE=audit
RUN mkdir -p public && npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 TZ=Asia/Jakarta
RUN apk add --no-cache tzdata \
 && addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs \
 && mkdir -p /app/.private-media /app/.next/cache \
 && chown -R 1001:1001 /app
COPY --from=builder --chown=1001:1001 /app/.next/standalone ./
COPY --from=builder --chown=1001:1001 /app/.next/static ./.next/static
COPY --from=builder --chown=1001:1001 /app/public ./public
COPY --chown=1001:1001 deploy/container-entrypoint.mjs deploy/run-billing-job.mjs ./deploy/
USER 1001:1001
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["node", "deploy/container-entrypoint.mjs"]
CMD ["node", "server.js"]
