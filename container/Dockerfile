# Prepares an MKV from a YouTube link. Published by `wrangler deploy`, which needs Docker running.
FROM node:24-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
  && rm -rf /var/lib/apt/lists/*
# YouTube changes often: when downloads start to fail, try a newer version first.
RUN python3 -m venv /opt/yt && /opt/yt/bin/pip install --no-cache-dir "yt-dlp[default]==2026.12.12"
WORKDIR /app
COPY job.mjs server.mjs ./
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
