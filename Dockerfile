FROM jim60105/bgutil-pot:latest AS pot
FROM node:22-bookworm-slim

COPY --from=pot /bgutil-pot /usr/local/bin/bgutil-pot

RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg python3 python3-pip build-essential cmake git curl ca-certificates && \
    pip3 install --no-cache-dir --break-system-packages -U yt-dlp bgutil-ytdlp-pot-provider && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 3000

CMD ["sh", "-c", "bgutil-pot server --host 127.0.0.1 --port 4416 & exec node server.js"]
