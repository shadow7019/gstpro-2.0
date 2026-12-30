#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
yarn --cwd frontend install --frozen-lockfile
yarn --cwd frontend build
python -m backend.build_executable
