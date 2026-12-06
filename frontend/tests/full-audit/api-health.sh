#!/usr/bin/env bash

BASE_URL="${BASE_URL:-http://localhost:8000}"
REPORT="tests/full-audit/api-health-results.txt"

echo "VSW RESTAURANT OS API AUDIT" > "$REPORT"
echo "Base URL: $BASE_URL" >> "$REPORT"
echo "" >> "$REPORT"

ENDPOINTS=(
  "/health"
  "/docs"
  "/openapi.json"
)

for ENDPOINT in "${ENDPOINTS[@]}"; do
  CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE_URL$ENDPOINT")

  echo "$ENDPOINT : HTTP $CODE" | tee -a "$REPORT"
done

echo ""
echo "Report saved: $REPORT"
