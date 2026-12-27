#!/usr/bin/env bash
# Build the committed code into a new image and replace the live container. If the build fails, the live app keeps running.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree is not clean; commit first." >&2
  exit 1
fi

compose=(docker compose -f deploy/docker-compose.yml)

# Keep the running version as recipereaper-app:previous for a rollback
if docker image inspect recipereaper-app:latest >/dev/null 2>&1; then
  docker tag recipereaper-app:latest recipereaper-app:previous
fi

"${compose[@]}" build
if ! "${compose[@]}" up -d --wait --wait-timeout 90; then
  echo "App did not become healthy; check: docker logs --tail 50 recipereaper-app-1" >&2
  echo "Rollback: see deploy/README.md" >&2
  exit 1
fi

curl -fsS --max-time 5 http://localhost:3001/health
echo; echo "Live: $(git log -1 --format='%h %s')"

# Remove images of older deploys
docker image prune -f --filter label=com.docker.compose.project=recipereaper >/dev/null
