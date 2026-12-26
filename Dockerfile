FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py schema.sql ./
COPY static ./static
USER 10001
ENV PUBLIC_DEMO=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1
CMD ["sh","-c","exec python -m uvicorn server:app --host 0.0.0.0 --port ${PORT:-8000}"]
