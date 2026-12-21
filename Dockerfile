FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates libarchive-tools && mkdir /data && chown node /data
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY seed.mjs ./
RUN node seed.mjs
COPY *.mjs ./
COPY public ./public
USER node
ENV DB=/data/twiggy.sqlite
ENV BIND=0.0.0.0
EXPOSE 3000
CMD ["node","server.mjs"]
