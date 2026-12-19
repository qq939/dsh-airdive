#!/usr/bin/env bash
# air-dive installer for macOS / Linux: repo checkout or clone, CLI wrapper, WorkBuddy skill + MCP entry.
set -euo pipefail

REPO_URL="${AIR_DIVE_REPO_URL:-https://github.com/qq939/dsh-airdive.git}"
DEST="${AIR_DIVE_DIR:-$HOME/.airdive/dsh-airdive}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"

if [ -f "$SCRIPT_DIR/../bin/air-dive.mjs" ]; then
  SRC="$(cd "$SCRIPT_DIR/.." && pwd)"
else
  if [ ! -f "$DEST/bin/air-dive.mjs" ]; then
    echo "[air-dive] cloning $REPO_URL -> $DEST"
    mkdir -p "$(dirname "$DEST")"
    git clone --depth 1 "$REPO_URL" "$DEST"
  fi
  SRC="$DEST"
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[air-dive] Node.js 18+ is required (node not found)." >&2
  exit 1
fi
NODE="$(command -v node)"
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' || { echo "[air-dive] Node.js 18+ required, have $("$NODE" -v)"; exit 1; }

# CLI wrapper on PATH (if ~/.local/bin is on PATH; otherwise print the path)
mkdir -p "$HOME/.local/bin"
cat > "$HOME/.local/bin/air-dive" <<EOF
#!/usr/bin/env bash
exec "$NODE" "$SRC/bin/air-dive.mjs" "\$@"
EOF
chmod +x "$HOME/.local/bin/air-dive"

# WorkBuddy skill
if [ -d "$HOME/.workbuddy" ] || [ "${AIR_DIVE_FORCE:-0}" = "1" ]; then
  mkdir -p "$HOME/.workbuddy/skills/air-dive"
  cp "$SRC/skill/SKILL.md" "$HOME/.workbuddy/skills/air-dive/SKILL.md"
  echo "[air-dive] installed WorkBuddy skill: $HOME/.workbuddy/skills/air-dive/SKILL.md"
fi

# WorkBuddy MCP entry (merge, keep existing entries)
if [ -d "$HOME/.workbuddy" ]; then
  "$NODE" - "$HOME/.workbuddy/mcp.json" "$SRC/bin/air-dive.mjs" "$NODE" <<'EOF'
const fs = require('fs')
const [file, script, node] = process.argv.slice(2)
let doc = {}
try { doc = JSON.parse(fs.readFileSync(file, 'utf8')) } catch {}
if (!doc.mcpServers) doc.mcpServers = {}
if (fs.existsSync(file)) fs.copyFileSync(file, file + '.bak-' + Date.now())
doc.mcpServers['air-dive'] = { command: node, args: [script, 'serve'] }
fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n')
console.log('[air-dive] merged MCP server into ' + file)
EOF
fi

echo
echo "[air-dive] installed at: $SRC"
echo "[air-dive] CLI: $HOME/.local/bin/air-dive   (add ~/.local/bin to PATH if needed)"
echo "[air-dive] verify:  $NODE $SRC/bin/air-dive.mjs doctor"
echo "[air-dive] dashboard: $NODE $SRC/bin/air-dive.mjs dashboard   -> http://127.0.0.1:47321/"
echo "[air-dive] Restart WorkBuddy to load ~/.workbuddy/mcp.json and the skill."
if [ "$(uname -s)" = "Darwin" ]; then
  echo "[air-dive] macOS: native needs Screen Recording + Accessibility. MacBook can use AIR_DIVE_BACKEND=mbl (MacBuddyLive 127.0.0.1:8765)."
fi
