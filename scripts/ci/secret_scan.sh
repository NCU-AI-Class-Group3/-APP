#!/usr/bin/env bash
# 掃描「完整 Git 歷史」新增行中的高可信度機密格式（不是只看最新版本）。
# 找到任何一筆即失敗；不做允許清單，測試用假字串必須刻意寫成不符合真實格式。
set -euo pipefail
PATTERN='(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{35}|xox[baprs]-[A-Za-z0-9-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)'
hits=$(git log --all -p --no-color -G"$PATTERN" --format='COMMIT %h' | grep -E "^\+.*$PATTERN" || true)
if [ -n "$hits" ]; then
  echo "::error::secret-like strings found in history ($(printf '%s\n' "$hits" | wc -l) lines; values not printed)"
  git log --all --no-color -G"$PATTERN" --format='%h %s' --name-only | head -40
  exit 1
fi
# 不應被追蹤的檔案類型
bad=$(git ls-files | grep -iE '(^|/)\.env$|(^|/)\.env\.[^.]+\.local$|\.pem$|\.pfx$|\.p12$|\.bundle$|(^|/)assessment-keys' || true)
if [ -n "$bad" ]; then echo "::error::forbidden tracked files:"; echo "$bad"; exit 1; fi
echo "secret scan: clean ($(git rev-list --all --count) commits scanned)"
