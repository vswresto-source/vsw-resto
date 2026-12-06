import json
import os
import urllib.request
import urllib.error

BASE = os.getenv("BASE_URL", "http://localhost:8000")
SPEC = "../tests/full-audit/openapi.json"

with open(SPEC, encoding="utf-8") as f:
    schema = json.load(f)

passed = failed = skipped = 0

for path, methods in schema.get("paths", {}).items():
    for method, details in methods.items():
        if method.lower() != "get":
            continue

        # Skip dynamic routes and required query parameters.
        if "{" in path:
            print("SKIP", method.upper(), path, "- path parameter required")
            skipped += 1
            continue

        required = [
            p["name"] for p in details.get("parameters", [])
            if p.get("in") == "query" and p.get("required")
        ]

        if required:
            print("SKIP", method.upper(), path, "- required query parameters")
            skipped += 1
            continue

        try:
            req = urllib.request.Request(BASE + path, method="GET")
            with urllib.request.urlopen(req, timeout=10) as response:
                code = response.status

        except urllib.error.HTTPError as e:
            code = e.code
        except Exception as e:
            print("FAIL", method.upper(), path, str(e))
            failed += 1
            continue

        if 200 <= code < 300:
            print("PASS", method.upper(), path, code)
            passed += 1
        elif code in (401, 403):
            print("AUTH", method.upper(), path, code, "- authentication required")
            skipped += 1
        else:
            print("FAIL", method.upper(), path, code)
            failed += 1

print("\n========== API TEST SUMMARY ==========")
print("Passed:", passed)
print("Failed:", failed)
print("Skipped:", skipped)
