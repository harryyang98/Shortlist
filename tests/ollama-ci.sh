#!/usr/bin/env bash
set -euo pipefail
[[ ${RUNNER_ENVIRONMENT:-} == github-hosted ]]
container=$(docker run --rm -d -p 127.0.0.1:11434:11434 -e OLLAMA_NO_CLOUD=1 ollama/ollama:0.13.5)
trap 'docker stop "$container" >/dev/null' EXIT
curl --retry 12 --retry-delay 1 --retry-all-errors -fsS http://127.0.0.1:11434/api/version
for attempt in 1 2 3; do
  if docker exec "$container" ollama pull smollm2:135m; then break; fi
  if [[ $attempt == 3 ]]; then exit 1; fi
  sleep 5
done
node tests/ollama-browser.mjs
