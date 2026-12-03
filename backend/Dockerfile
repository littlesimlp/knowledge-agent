FROM python:3.12-slim

# Optional package index override for slow/blocked PyPI.
# Example: --build-arg UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple
ARG UV_DEFAULT_INDEX=https://pypi.org/simple
ARG PIP_INDEX_URL=https://pypi.org/simple

# Use uv inside the container, same tool as local dev
RUN pip install --no-cache-dir --index-url "${PIP_INDEX_URL}" uv

# Flush print()/logs immediately instead of buffering
ENV PYTHONUNBUFFERED=1

WORKDIR /app

# Copy only dependency manifests first: this layer stays cached
COPY pyproject.toml uv.lock ./
# Sequential downloads + long timeout: mirrors often drop parallel connections
RUN UV_DEFAULT_INDEX="${UV_DEFAULT_INDEX}" \
    UV_CONCURRENT_DOWNLOADS=1 \
    UV_HTTP_TIMEOUT=300 \
    UV_HTTP_RETRIES=5 \
    uv sync --frozen --no-dev

# Copy code after deps: editing code only rebuilds the layers below
COPY app ./app

# lembic upgrade head
COPY alembic.ini ./
COPY alembic ./alembic

# Make uvicorn available inside the container
ENV PATH="/app/.venv/bin:$PATH"

EXPOSE 8000

# Must bind 0.0.0.0, otherwise the published port cannot reach the process
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]