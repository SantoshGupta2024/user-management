#!/usr/bin/env bash
# Usage: ./scripts/smoke-test.sh [base-url]   (default http://localhost:8080)
# Requires: curl. Run while the app is up. Creates a user named smoke<timestamp>.

BASE="${1:-http://localhost:8080}"
WORK="$(mktemp -d)"
ADMIN_JAR="$WORK/admin.txt"
ALICE_JAR="$WORK/alice.txt"
PASS=0
FAIL=0

check() {
  local name="$1" expected="$2" actual="$3"
  if [ "$expected" = "$actual" ]; then
    echo "PASS  $name (HTTP $actual)"
    PASS=$((PASS + 1))
  else
    echo "FAIL  $name (expected $expected, got $actual)"
    FAIL=$((FAIL + 1))
  fi
}

xsrf() {
  awk '$6 == "XSRF-TOKEN" { print $7 }' "$1" | tail -n 1
}

login() {
  local jar="$1" user="$2" pass="$3"
  curl -s -o /dev/null -c "$jar" "$BASE/api/auth/csrf"
  curl -s -o "$WORK/login.json" -w "%{http_code}" -b "$jar" -c "$jar" \
    -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $(xsrf "$jar")" \
    -d "{\"username\":\"$user\",\"password\":\"$pass\"}" "$BASE/api/auth/login"
}

code=$(curl -s -o "$WORK/index.html" -w "%{http_code}" "$BASE/")
check "GET / serves Angular index.html" 200 "$code"
grep -q "<app-root>" "$WORK/index.html" && echo "      index.html contains <app-root>"

code=$(curl -s -o "$WORK/deep.html" -w "%{http_code}" "$BASE/users/1/edit")
check "GET /users/1/edit (SPA fallback)" 200 "$code"
grep -q "<app-root>" "$WORK/deep.html" && echo "      deep link returned index.html"

code=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/missing-file.js")
check "GET /missing-file.js is a real 404 (no fallback for files)" 404 "$code"

code=$(curl -s -o "$WORK/anon.json" -w "%{http_code}" "$BASE/api/users")
check "GET /api/users without login" 401 "$code"
echo "      body: $(cat "$WORK/anon.json")"

code=$(login "$ADMIN_JAR" admin wrong-password)
check "login with wrong password" 401 "$code"

code=$(login "$ADMIN_JAR" admin admin123)
check "login as admin" 200 "$code"

code=$(curl -s -o "$WORK/list.json" -w "%{http_code}" -b "$ADMIN_JAR" \
  "$BASE/api/users?page=0&size=5&sort=username,asc&search=")
check "GET /api/users as admin (paged)" 200 "$code"
echo "      body (truncated): $(head -c 200 "$WORK/list.json")..."

code=$(login "$ALICE_JAR" alice alice123)
check "login as alice" 200 "$code"
code=$(curl -s -o /dev/null -w "%{http_code}" -b "$ALICE_JAR" "$BASE/api/users")
check "GET /api/users as alice (USER role)" 403 "$code"
code=$(curl -s -o /dev/null -w "%{http_code}" -b "$ALICE_JAR" "$BASE/api/profile")
check "GET /api/profile as alice" 200 "$code"

NEW="smoke$(date +%s)"
BODY="{\"username\":\"$NEW\",\"email\":\"$NEW@example.com\",\"firstName\":\"Smoke\",\"lastName\":\"Test\",\"password\":\"secret123\",\"role\":\"USER\",\"active\":true}"

code=$(curl -s -o "$WORK/nocsrf.json" -w "%{http_code}" -b "$ADMIN_JAR" -H "Content-Type: application/json" \
  -d "$BODY" "$BASE/api/users")
check "POST /api/users WITHOUT X-XSRF-TOKEN header" 403 "$code"
echo "      body: $(cat "$WORK/nocsrf.json")"

code=$(curl -s -o "$WORK/created.json" -w "%{http_code}" -b "$ADMIN_JAR" -c "$ADMIN_JAR" \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $(xsrf "$ADMIN_JAR")" -d "$BODY" "$BASE/api/users")
check "POST /api/users WITH X-XSRF-TOKEN header" 201 "$code"
echo "      body: $(cat "$WORK/created.json")"

code=$(curl -s -o "$WORK/dup.json" -w "%{http_code}" -b "$ADMIN_JAR" \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $(xsrf "$ADMIN_JAR")" -d "$BODY" "$BASE/api/users")
check "POST duplicate username" 409 "$code"
echo "      body: $(cat "$WORK/dup.json")"

code=$(curl -s -o "$WORK/invalid.json" -w "%{http_code}" -b "$ADMIN_JAR" \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: $(xsrf "$ADMIN_JAR")" \
  -d '{"username":"x","email":"bad","firstName":"","lastName":"T","password":"short","role":"USER"}' \
  "$BASE/api/users")
check "POST invalid payload (validation)" 400 "$code"
echo "      body: $(cat "$WORK/invalid.json")"

ADMIN_ID=$(curl -s -b "$ADMIN_JAR" "$BASE/api/auth/me" | sed -E 's/.*"id":([0-9]+).*/\1/')
code=$(curl -s -o "$WORK/self.json" -w "%{http_code}" -b "$ADMIN_JAR" -X DELETE \
  -H "X-XSRF-TOKEN: $(xsrf "$ADMIN_JAR")" "$BASE/api/users/$ADMIN_ID")
check "admin deletes own account (blocked)" 409 "$code"
echo "      body: $(cat "$WORK/self.json")"

code=$(curl -s -o /dev/null -w "%{http_code}" -b "$ADMIN_JAR" -c "$ADMIN_JAR" -X POST \
  -H "X-XSRF-TOKEN: $(xsrf "$ADMIN_JAR")" "$BASE/api/auth/logout")
check "logout" 204 "$code"
code=$(curl -s -o /dev/null -w "%{http_code}" -b "$ADMIN_JAR" "$BASE/api/auth/me")
check "GET /api/auth/me after logout" 401 "$code"

echo
echo "Created user: $NEW (re-run after a restart and look it up to prove persistence)"
echo "Result: $PASS passed, $FAIL failed"
rm -rf "$WORK"
[ "$FAIL" -eq 0 ]
