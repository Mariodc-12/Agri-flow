#!/usr/bin/env bash
# One Vercel project serves both apps: the farmer/buyer app at "/" and the admin portal at "/admin/".
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/vercel-dist"
rm -rf "$OUT"

( cd "$ROOT/apps/mobile-farmer" && npx expo export --platform web )
cp -R "$ROOT/apps/mobile-farmer/dist" "$OUT"

# Home-screen icon, favicon and install manifest (the Expo export doesn't add these itself).
true  # (Expo already copies public/ into the export)
python3 - "$OUT/index.html" <<'PY'
import re, sys
p = sys.argv[1]
s = open(p).read()
s = re.sub(r'<link[^>]+rel="(shortcut )?icon"[^>]*>', '', s)
tags = ('<link rel="icon" type="image/png" href="/favicon.png">'
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">'
        '<link rel="manifest" href="/manifest.json">'
        '<meta name="theme-color" content="#DFF7E7">'
        '<meta name="apple-mobile-web-app-capable" content="yes">'
        '<meta name="apple-mobile-web-app-title" content="AgriFlow">')
s = s.replace('</head>', tags + '</head>', 1)
open(p, 'w').write(s)
PY

# The admin talks to the same API as the app.
( cd "$ROOT/apps/admin" && VITE_API_URL="${VITE_API_URL:-${EXPO_PUBLIC_API_URL:-}}" npx tsc -b && VITE_API_URL="${VITE_API_URL:-${EXPO_PUBLIC_API_URL:-}}" npx vite build --base=/admin/ --outDir "$OUT/admin" --emptyOutDir )

echo "Built web app + admin into $OUT"
