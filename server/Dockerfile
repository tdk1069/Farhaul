FROM node:24.24.0-alpine3.24
WORKDIR /app
COPY package.json ./
COPY migrations ./migrations
COPY src ./src
# A new named volume copies this ownership, so the non-root user can write to it.
RUN mkdir /data && chown node:node /data
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 DB_PATH=/data/farhaul.db
USER node
VOLUME /data
HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
CMD ["node", "src/index.js"]
