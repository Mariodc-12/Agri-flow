#!/usr/bin/env bash
# One Vercel project serves both apps: the farmer/buyer app at "/" and the admin portal at "/admin/".
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vercel-dist"
rm -rf "$OUT"

( cd "$ROOT/apps/mobile-farmer" && npx expo export --platform web )
cp -R "$ROOT/apps/mobile-farmer/dist" "$OUT"

# The admin talks to the same API as the app.
( cd "$ROOT/apps/admin" && VITE_API_URL="${VITE_API_URL:-${EXPO_PUBLIC_API_URL:-}}" npx tsc -b && VITE_API_URL="${VITE_API_URL:-${EXPO_PUBLIC_API_URL:-}}" npx vite build --base=/admin/ --outDir "$OUT/admin" --emptyOutDir )

echo "Built web app + admin into $OUT"
