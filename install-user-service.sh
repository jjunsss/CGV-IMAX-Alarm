#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
unit_dir="${XDG_CONFIG_HOME:-${HOME}/.config}/systemd/user"
unit_name="cgv-imax-alert.service"
node_path="$(command -v node)"
display_value="${DISPLAY:-:0}"
xauthority_value="${XAUTHORITY:-${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/gdm/Xauthority}"

if (( "$(node -p 'Number(process.versions.node.split(`.`)[0])')" < 22 )); then
  echo "Node.js 22 이상이 필요합니다: $node_path" >&2
  exit 1
fi

mkdir -p "$unit_dir"
node "$project_dir/scripts/render-service.mjs" \
  "$project_dir/systemd/cgv-imax-alert.service.in" \
  "$unit_dir/$unit_name" \
  "$project_dir" \
  "$node_path" \
  "$display_value" \
  "$xauthority_value"

if [[ "${1:-}" == "--final-test" ]]; then
  mkdir -p "$project_dir/data"
  : > "$project_dir/data/send-final-test-once"
fi

systemctl --user daemon-reload
systemctl --user enable "$unit_name" >/dev/null
systemctl --user restart "$unit_name"

if [[ "${1:-}" == "--final-test" ]]; then
  for _ in $(seq 1 45); do
    if [[ ! -e "$project_dir/data/send-final-test-once" ]] && \
       [[ "$(systemctl --user is-active "$unit_name" 2>/dev/null)" == "active" ]]; then
      echo "최종 Slack 테스트와 서비스 시작을 확인했습니다."
      systemctl --user --no-pager status "$unit_name" | sed -n '1,12p'
      exit 0
    fi
    sleep 1
  done
  echo "최종 테스트를 확인하지 못했습니다. 로그를 확인하세요:" >&2
  journalctl --user -u "$unit_name" -n 50 --no-pager >&2
  exit 1
fi

systemctl --user --no-pager status "$unit_name" | sed -n '1,12p'
