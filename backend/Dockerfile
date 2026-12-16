FROM python:3.11-slim

WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

# Copy requirements
COPY requirements.txt .

# Install dependencies (all have prebuilt wheels, so no compiler or libpq-dev is needed)
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt

# Copy backend codebase
COPY . .

# Expose FastAPI port
EXPOSE 8000

# Seed the database if it is empty, then run the FastAPI app
RUN chmod +x entrypoint.sh
CMD ["./entrypoint.sh"]
