FROM node:22-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 CHROMA_PATH=/tmp/coursewise-chroma EMBEDDING_PROVIDER=gemini LLM_PROVIDER=gemini
WORKDIR /app
COPY requirements-web.txt ./
RUN pip install --no-cache-dir -r requirements-web.txt
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY backend ./backend
COPY course_videos.json ./course_videos.json
COPY deploy/coursewise-index.tar.gz.enc /app/coursewise-index.tar.gz.enc
COPY --from=frontend /build/frontend/dist ./frontend/dist
COPY deploy/start.sh /app/start.sh
RUN chmod +x /app/start.sh
EXPOSE 10000
CMD ["/app/start.sh"]
