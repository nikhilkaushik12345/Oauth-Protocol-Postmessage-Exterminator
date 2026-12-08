#!/bin/bash
# v14 proof run — CodeQL leg. Builds a database from the staged bundle
# corpus (the 6 minified proof-run bundles only) and runs the same two
# queries as the v13 cross-check: MissingOriginCheck (CWE-020) and
# PostMessageStar (CWE-201). CodeQL 2.27.6, repo already present at
# /home/hatch/codeql-work (installed in v3). Output CSVs land in docs/.
#   bash scripts/proof-run-codeql.sh
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CODEQL=/home/hatch/codeql-work/codeql/codeql
REPO=/home/hatch/codeql-work/codeql-repo
CORPUS=/tmp/proof-run-v14/bundles
DB=/tmp/proof-run-v14/db-proof-v14
OUT="$ROOT/docs/proof-run-v14-codeql"
mkdir -p "$OUT"
if [ ! -d "$CORPUS/337-real-bundle-react" ]; then
  echo "corpus missing — run node scripts/proof-run.js first (it stages $CORPUS)"
  exit 1
fi
rm -rf "$DB"
"$CODEQL" database create "$DB" --language=javascript --source-root="$CORPUS"
"$CODEQL" database analyze "$DB" \
  "$REPO/javascript/ql/src/Security/CWE-020/MissingOriginCheck.ql" \
  "$REPO/javascript/ql/src/Security/CWE-201/PostMessageStar.ql" \
  --format=csv --output="$OUT/results.csv" \
  --additional-packs="$REPO"
echo "wrote $OUT/results.csv"
wc -l "$OUT/results.csv"
