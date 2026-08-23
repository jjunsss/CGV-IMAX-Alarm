#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
env_file="$project_dir/.env"

set_env() {
  printf '%s\0%s' "$1" "$2" | node "$project_dir/scripts/set-env-from-stdin.mjs" "$env_file"
}

echo "CGV IMAX Alarm 설치"
echo
echo "주의사항"
echo "- PC가 꺼지거나 절전 상태면 검사와 알림이 중단됩니다."
echo "- 로그아웃하면 사용자 서비스가 중단되고, 다시 로그인하면 자동 시작됩니다."
echo "- 터미널은 닫아도 되지만 전용 Chrome 창은 닫지 않는 편이 좋습니다."
echo "- 좌석 선택이나 자동 예매는 하지 않으며, 새 날짜/상영 회차만 알립니다."
echo "- CGV 공식 API가 아니므로 반복 조회가 허용된다고 보장할 수 없습니다. 5분 주기를 권장합니다."
echo "- 1/3/5분은 전체 검사가 끝난 뒤 대기 시간입니다. 날짜가 많으면 실제 간격은 더 깁니다."
echo "- CGV 접근 제한이 감지되면 우회하지 않고 6시간 동안 중단합니다."
echo
IFS= read -r -p "위 내용을 확인했으면 '확인'을 입력하세요: " acknowledgement
if [[ "$acknowledgement" != "확인" ]]; then
  echo "설치를 취소했습니다."
  exit 1
fi

for command in node google-chrome systemctl; do
  if ! command -v "$command" >/dev/null 2>&1; then
    echo "필수 명령을 찾을 수 없습니다: $command" >&2
    exit 1
  fi
done
if (( "$(node -p 'Number(process.versions.node.split(`.`)[0])')" < 22 )); then
  echo "Node.js 22 이상이 필요합니다." >&2
  exit 1
fi
if ! systemctl --user is-system-running >/dev/null 2>&1; then
  echo "systemd 사용자 서비스를 사용할 수 없습니다." >&2
  exit 1
fi

if [[ ! -f "$env_file" ]]; then
  install -m 0600 "$project_dir/.env.example" "$env_file"
fi

echo
echo "감시할 IMAX 극장을 선택하세요."
echo "1) 센텀시티"
echo "2) 용산아이파크몰"
echo "3) 둘 다"
IFS= read -r -p "선택 [1-3]: " theater_choice
case "$theater_choice" in
  1) theaters="centum" ;;
  2) theaters="yongsan" ;;
  3) theaters="centum,yongsan" ;;
  *) echo "잘못된 선택입니다." >&2; exit 1 ;;
esac

echo
echo "전체 검사를 마친 뒤 다음 검사까지 기다릴 시간을 선택하세요."
echo "1) 1분"
echo "2) 3분"
echo "3) 5분 (권장)"
IFS= read -r -p "선택 [1-3]: " interval_choice
case "$interval_choice" in
  1) poll_seconds="60" ;;
  2) poll_seconds="180" ;;
  3) poll_seconds="300" ;;
  *) echo "잘못된 선택입니다." >&2; exit 1 ;;
esac

echo
IFS= read -r -p "영화 키워드 (비우면 모든 IMAX 영화): " movie_keywords

echo
echo "Slack Incoming Webhook URL을 입력하세요. 화면과 셸 기록에 표시되지 않습니다."
echo "만드는 방법: https://api.slack.com/messaging/webhooks"
IFS= read -r -s -p "Webhook URL: " webhook_url
echo
if [[ ! "$webhook_url" =~ ^https://hooks\.slack\.com/services/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+$ ]]; then
  unset webhook_url
  echo "Slack Incoming Webhook URL 형식이 올바르지 않습니다." >&2
  exit 1
fi

set_env CGV_THEATERS "$theaters"
set_env CGV_POLL_SECONDS "$poll_seconds"
set_env CGV_MOVIE_KEYWORDS "$movie_keywords"
set_env SLACK_WEBHOOK_URL "$webhook_url"
unset webhook_url
chmod 600 "$env_file"

echo
echo "현재 공개된 회차를 기준 상태로 저장합니다. 몇 분 걸릴 수 있습니다."
cd "$project_dir"
node monitor.mjs --once --no-notify

echo
echo "자동 서비스를 설치하고, 실제 서비스에서 Slack 테스트 메시지를 보냅니다."
"$project_dir/install-user-service.sh" --final-test

echo
echo "설치 완료"
echo "- 터미널은 닫아도 됩니다."
echo "- PC 전원, 로그인 세션, 전용 Chrome은 유지하세요."
echo "- 로그: journalctl --user -u cgv-imax-alert.service -f"
