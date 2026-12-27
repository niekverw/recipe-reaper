#!/usr/bin/env bash
# Build the working tree and restart the live app. If the build fails, the app is not restarted.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

# Same Node version as the service
export PATH="/home/tafelplankje/.nvm/versions/node/v20.19.5/bin:$PATH"

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree is not clean; commit or stash first." >&2
  exit 1
fi

npm run build
sudo systemctl restart recipereaper

for _ in {1..60}; do
  if curl -fsS --max-time 2 http://localhost:3001/health 2>/dev/null; then
    echo; echo "Live: $(git log -1 --format='%h %s')"
    exit 0
  fi
  sleep 1
done
echo "App did not become healthy; check: journalctl -u recipereaper -n 50" >&2
exit 1
