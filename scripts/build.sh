#!/usr/bin/env bash
# Builds every connector in connectors/ into dist/<file>.tapestry.
#
# Usage: scripts/build.sh            build all connectors
#        scripts/build.sh narro      build only the named connector(s)
#
# Before zipping, each connector is checked: every .json file must parse and
# plugin.js must be valid JavaScript (needs Node.js; skipped if it's missing).
set -euo pipefail

cd "$(dirname "$0")/.."

# One line per connector: source folder | output file | layout
#   flat   – files sit at the top of the archive
#   folder – files sit inside a folder named after the connector's "id"
#            (the layout Tapestry Loom produces)
CONNECTORS=(
	"fxtwitter|fxtwitter.tapestry|folder"
	"narro|Narro.tapestry|flat"
	"nitter|nitter.tapestry|flat"
	"trumps-truth|TrumpsTruth.tapestry|flat"
)

wanted=("$@")
is_wanted() {
	[[ ${#wanted[@]} -eq 0 ]] && return 0
	local w
	for w in "${wanted[@]}"; do [[ "$w" == "$1" ]] && return 0; done
	return 1
}

check() {
	local dir="$1" f
	if ! command -v node >/dev/null 2>&1; then
		echo "  (node not found, skipping checks)"
		return 0
	fi
	for f in "$dir"/*.json; do
		node -e 'JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))' "$f" \
			|| { echo "  invalid JSON: $f" >&2; return 1; }
	done
	node --check "$dir/plugin.js" || { echo "  syntax error: $dir/plugin.js" >&2; return 1; }
}

config_value() {
	# Reads a top-level string or number from plugin-config.json.
	node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(c[process.argv[2]] ?? "")' \
		"$1/plugin-config.json" "$2" 2>/dev/null \
	|| sed -n "s/.*\"$2\"[[:space:]]*:[[:space:]]*\"\{0,1\}\([^\",]*\).*/\1/p" "$1/plugin-config.json" | head -n 1
}

mkdir -p dist
built=0
for entry in "${CONNECTORS[@]}"; do
	IFS='|' read -r name file layout <<<"$entry"
	is_wanted "$name" || continue
	dir="connectors/$name"
	echo "• $name → dist/$file"
	check "$dir"

	out="$PWD/dist/$file"
	rm -f "$out"
	stage="$(mktemp -d)"
	if [[ "$layout" == "folder" ]]; then
		id="$(config_value "$dir" id)"
		[[ -n "$id" ]] || { echo "  no id in $dir/plugin-config.json" >&2; exit 1; }
		mkdir -p "$stage/$id"
		cp -p "$dir"/* "$stage/$id/"
	else
		cp -p "$dir"/* "$stage/"
	fi
	(cd "$stage" && zip -q -r -X "$out" . -x '.*' -x '*/.*')
	rm -rf "$stage"
	built=$((built + 1))
done

if [[ $built -eq 0 ]]; then
	echo "No connector matched: ${wanted[*]}" >&2
	exit 1
fi
echo "Built $built connector(s) in dist/"
