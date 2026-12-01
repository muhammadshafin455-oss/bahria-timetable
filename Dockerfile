# One container = the whole app: FastAPI backend + the built React UI on the same port.
# Build:  docker build -t timetable .
# Run:    docker run -p 8000:8000 timetable      -> http://localhost:8000

FROM node:20-slim AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PORT=8000
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
# OR-Tools is only needed for the offline benchmark script, so it is skipped in the web image.
RUN grep -v '^ortools' backend/requirements.txt > /tmp/req.txt && pip install --no-cache-dir -r /tmp/req.txt
COPY backend/ backend/
COPY --from=web /app/frontend/dist frontend/dist
WORKDIR /app/backend
EXPOSE 8000
CMD ["sh", "-c", "uvicorn timetable.api:app --host 0.0.0.0 --port ${PORT}"]
