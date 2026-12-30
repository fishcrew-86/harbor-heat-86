# One container serves the game page and the crew's town (ADR-013). See server/README.md, "Host it on a Raspberry Pi".
# Builds natively on arm64 (Raspberry Pi) and amd64.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build:bundle
# One plain JavaScript file, so the final image needs no node_modules. esbuild comes with Vite.
RUN npx --no-install esbuild server/index.ts --bundle --platform=node --format=esm --target=node22 --outfile=server-out/index.mjs

FROM node:22-slim
WORKDIR /app
COPY --from=build /app/server-out server
COPY --from=build /app/dist dist
# The town is saved here: docker-compose.yml keeps it in a volume across updates
RUN mkdir data && chown node:node data
ENV NODE_ENV=production PORT=4186 DATA_DIR=/app/data
EXPOSE 4186
HEALTHCHECK --interval=30s --timeout=5s CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.PORT+'/crew').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"]
USER node
# --lan: listen outside the container too
CMD ["node", "server/index.mjs", "--lan"]
