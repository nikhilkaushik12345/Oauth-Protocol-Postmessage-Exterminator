#!/usr/bin/env bash
# v12 — one-command provisioning for the opt-in embedding ranker.
#
# Fetches the public Xenova/all-MiniLM-L6-v2 weights (free, 23 MB)
# with curl into local-model/ and installs @xenova/transformers
# 2.17.2 (pinned, the version the v11 trial measured) into
# embedding-runtime/ — a scratch runtime OUTSIDE the repo's own
# node_modules, so the main package.json stays clean and the default
# ranker is untouched. Both directories are gitignored: weights are
# NEVER vendored into the repo, and enabling the ranker stays a
# one-command owner decision.
#
#   bash scripts/provision-embedding.sh
#
# Idempotent: files already present are skipped (re-run is cheap).
# Costs, measured 2026-12-08: weights 23 MB, runtime ~255 MB on disk
# (onnxruntime-node prebuilds), ~45 s total on this machine.
# The platform's own Node fetch cannot download the weights through
# the sandbox proxy (two v11 HeadersTimeout failures) — curl is the
# working route, which is why this script uses it.
#
# Enable the ranker after provisioning with:
#   OAUTH_EMBEDDING_MODEL_DIR=<repo>/local-model \
#   OAUTH_EMBEDDING_RUNTIME_DIR=<repo>/embedding-runtime \
#   node src/index.js rank:embedding
# Without those variables the default ranker is unchanged.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODEL_DIR="${OAUTH_EMBEDDING_MODEL_DIR:-$ROOT/local-model}"
RUNTIME_DIR="${OAUTH_EMBEDDING_RUNTIME_DIR:-$ROOT/embedding-runtime}"
BASE="https://huggingface.co/Xenova/all-MiniLM-L6-v2/resolve/main"
FILES="config.json tokenizer.json tokenizer_config.json vocab.txt onnx/model_quantized.onnx onnx/config.json"

echo "provisioning embedding ranker"
echo "  weights: $MODEL_DIR"
echo "  runtime: $RUNTIME_DIR"
mkdir -p "$MODEL_DIR/onnx" "$RUNTIME_DIR"
for f in $FILES; do
  if [ -s "$MODEL_DIR/$f" ]; then
    echo "  skip $f (present, $(stat -c%s "$MODEL_DIR/$f") bytes)"
  else
    echo "  fetch $f"
    curl -sL --max-time 300 -o "$MODEL_DIR/$f" "$BASE/$f"
  fi
done
if [ ! -s "$MODEL_DIR/onnx/model_quantized.onnx" ]; then
  echo "ERROR: weights missing after fetch: $MODEL_DIR/onnx/model_quantized.onnx" >&2
  exit 1
fi
echo "  weights OK: $(stat -c%s "$MODEL_DIR/onnx/model_quantized.onnx") bytes"
if [ -f "$RUNTIME_DIR/node_modules/@xenova/transformers/package.json" ]; then
  echo "  skip runtime install (present)"
else
  echo "  install @xenova/transformers@2.17.2 into $RUNTIME_DIR"
  (cd "$RUNTIME_DIR" && npm init -y >/dev/null 2>&1 && npm install @xenova/transformers@2.17.2 --no-audit --no-fund)
fi
echo "provisioned. Enable with:"
echo "  OAUTH_EMBEDDING_MODEL_DIR=$MODEL_DIR OAUTH_EMBEDDING_RUNTIME_DIR=$RUNTIME_DIR node src/index.js rank:embedding"
