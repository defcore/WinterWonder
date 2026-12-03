#!/bin/sh
# Status line for Claude Code that saves the subscription usage for WinterWunder.
#
# Claude Code sends session data as JSON on stdin; `rate_limits` holds the used percentage of the
# 5-hour and the weekly window. This script stores that part in ~/.claude/winterwunder-usage.json,
# where the app reads it, and prints a short usage line. Needs jq.
#
# ~/.claude/settings.json:
#   { "statusLine": { "type": "command", "command": "/path/to/claude-usage-statusline.sh" } }
input=$(cat)
file="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/winterwunder-usage.json"

# Only overwrite when the data is there (it is missing before the first response of a session).
if printf '%s' "$input" | jq -e -c 'select(.rate_limits) | {rate_limits}' > "$file.tmp" 2>/dev/null; then
  mv "$file.tmp" "$file"
else
  rm -f "$file.tmp"
fi

printf '%s' "$input" | jq -r '
  def pct: if . == null then "–" else "\(. | round) %" end;
  "❄️ 5 h: \(.rate_limits.five_hour.used_percentage | pct)  week: \(.rate_limits.seven_day.used_percentage | pct)"'
