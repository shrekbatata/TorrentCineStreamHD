FROM node:20-bookworm-slim

RUN apt-get update && \
    apt-get install -y --no-install-recommends ffmpeg python3 python3-pip git ca-certificates && \
    pip3 install --no-cache-dir --break-system-packages -U yt-dlp bgutil-ytdlp-pot-provider && \
    git clone --single-branch --branch 1.2.2 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /opt/bgutil && \
    cd /opt/bgutil/server && \
    npm install && \
    npx tsc && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .

EXPOSE 3000

ENV NODE_OPTIONS="--max-old-space-size=200"
CMD ["sh", "-c", "(node /opt/bgutil/server/build/main.js &) && exec node server.js"]
