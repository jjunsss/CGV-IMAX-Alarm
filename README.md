# CGV IMAX Alarm

센텀시티 또는 용산아이파크몰 IMAX의 **새 날짜·새 상영 회차**를 확인해 Slack으로 알려주는 알림 도구입니다.
<img width="329" height="756" alt="{3CF8FCBA-F337-4EB3-B9F3-0C84FF24907C}" src="https://github.com/user-attachments/assets/3cf3ee80-efc3-4946-89fb-8a74926d2090" />

```text
🎬 CGV IMAX 새 회차가 열렸습니다

🎦 CGV 용산아이파크몰
📅 2026-08-29(토)
• 10:30–13:32 · 영화 제목 · IMAX관 · 잔여 624/624석

예매 확인: CGV 예매 페이지
```

## Features

- 센텀시티 / 용산아이파크몰 / 두 극장 동시 감시
- 전체 검사 후 1분 / 3분 / 5분 대기 선택
- 특정 영화 키워드 또는 모든 IMAX 영화 감시
- Slack Incoming Webhook 알림
- 첫 실행의 기존 회차는 알리지 않고 이후 추가된 회차만 알림

좌석 선택이나 예매는 하지 않습니다. 이미 열린 회차에서 취소 좌석이 생기는 변화도 알리지 않습니다.

## Setup

Linux, Node.js 22 이상, Google Chrome, Slack Incoming Webhook이 필요합니다.

```bash
git clone https://github.com/jjunsss/CGV-IMAX-Alarm.git
cd CGV-IMAX-Alarm
chmod +x setup.sh install-user-service.sh
./setup.sh
```

설치 화면에서 극장, 검사 대기 시간, 영화 키워드를 선택합니다. 마지막 단계에서 실제 Slack 테스트 메시지와 백그라운드 서비스 실행까지 확인합니다.

Slack Webhook은 [Slack 공식 안내](https://api.slack.com/messaging/webhooks)에 따라 만든 뒤 입력하세요. URL은 `.env`에만 저장되고 Git에는 포함되지 않습니다.

## Important

- **PC를 끄거나 절전 상태로 두면 검사하지 못합니다.**
- 터미널은 닫아도 되지만, 로그아웃하면 중단되고 다시 로그인하면 자동 시작됩니다.
- 검사에 사용하는 전용 Chrome 창은 닫지 않는 편이 좋습니다.
- 1/3/5분은 전체 검사가 끝난 뒤의 대기 시간입니다. 공개 날짜나 선택한 극장이 많으면 실제 확인 간격은 더 길어집니다.
- CGV가 접근을 제한하면 우회하지 않고 6시간 동안 검사를 중단합니다.

## Status

```bash
systemctl --user status cgv-imax-alert.service
journalctl --user -u cgv-imax-alert.service -f
```

중지와 재시작:

```bash
systemctl --user stop cgv-imax-alert.service
systemctl --user restart cgv-imax-alert.service
```

## Test

```bash
npm test
node monitor.mjs --once --no-notify
node monitor.mjs --test-notification
```

상세 설정 예시는 [.env.example](./.env.example)에 있습니다.
