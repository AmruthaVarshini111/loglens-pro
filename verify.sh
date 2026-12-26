#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker compose config --quiet
docker compose up --build --wait --wait-timeout 180
docker compose exec -T app python smoke.py
docker compose exec -T app python test_rules.py
docker compose exec -T app python evaluate.py
echo "Checks complete. Open http://localhost:8000. Stop with docker compose down."
