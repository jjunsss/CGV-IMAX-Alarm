# CGV IMAX Alarm

센텀시티 또는 용산아이파크몰 IMAX의 **새 날짜·새 상영 회차**를 확인해 Slack으로 알려주는 알림 도구입니다.

## Features

- 센텀시티 / 용산아이파크몰 / 두 극장 동시 감시
- 전체 검사 후 1분 / 3분 / 5분 대기 선택
- 특정 영화 키워드 또는 모든 IMAX 영화 감시
- 첫 실행의 기존 회차는 제외하고 이후 추가된 회차만 Slack 알림

<p align="center">
  <img width="280" alt="CGV IMAX 새 회차 Slack 알림 예시" src="https://github.com/user-attachments/assets/3cf3ee80-efc3-4946-89fb-8a74926d2090" />
  <br />
  <sub>실제 Slack 알림 예시</sub>
</p>

좌석 선택이나 예매는 하지 않습니다. 이미 열린 회차에서 취소 좌석이 생기는 변화도 알리지 않습니다.

## 가장 간단한 설치: Codex 또는 Claude Code 사용

[Codex CLI](https://developers.openai.com/codex/cli/) 또는 [Claude Code](https://docs.anthropic.com/en/docs/claude-code/getting-started)를 설치한 뒤 저장소를 엽니다.

```bash
git clone https://github.com/jjunsss/CGV-IMAX-Alarm.git
cd CGV-IMAX-Alarm
codex     # 또는 claude
```

아래 문장을 그대로 요청하면 됩니다.

```text
README를 읽고 setup.sh를 실행해서 CGV IMAX 알림을 설치해줘.
극장과 검사 주기는 나에게 물어보고, 마지막 Slack 테스트 메시지까지 확인해줘.
```

AI가 명령 실행 권한을 요청하면 내용을 확인한 뒤 승인하세요. Slack Webhook URL은 채팅에 붙여 넣지 말고 설치 화면의 숨김 입력란에 직접 입력하는 것이 안전합니다.

## 직접 설치

### 1. 준비

다음 환경이 필요합니다.

- Linux와 `systemd` 사용자 서비스
- Node.js 22 이상
- Google Chrome
- 알림을 받을 Slack 채널

### 2. Slack Incoming Webhook 만들기

1. [Slack 앱 관리 페이지](https://api.slack.com/apps)에서 **Create New App**을 선택합니다.
2. **From scratch**를 선택하고 앱 이름과 워크스페이스를 정합니다.
3. 앱 설정의 **Incoming Webhooks**에서 **Activate Incoming Webhooks**를 켭니다.
4. **Add New Webhook to Workspace**를 누릅니다.
5. 알림을 받을 채널을 선택하고 허용합니다.
6. 생성된 `https://hooks.slack.com/services/...` URL을 복사합니다.

Webhook URL은 비밀번호와 같습니다. GitHub, 이슈, 채팅 또는 화면 캡처에 공개하지 마세요.

### 3. 설치 스크립트 실행

```bash
git clone https://github.com/jjunsss/CGV-IMAX-Alarm.git
cd CGV-IMAX-Alarm
chmod +x setup.sh install-user-service.sh
./setup.sh
```

설치 화면에서 순서대로 선택하거나 입력합니다.

1. PC 전원·절전·로그아웃 관련 주의사항 확인
2. 센텀시티 / 용산아이파크몰 / 두 극장 중 선택
3. 전체 검사 후 1분 / 3분 / 5분 대기 선택
4. 영화 키워드 입력 — 비우면 모든 IMAX 영화 감시
5. Slack Webhook URL 숨김 입력

설치 스크립트가 현재 공개된 회차를 기준 상태로 저장한 뒤 백그라운드 서비스를 시작합니다. 마지막에 Slack 테스트 메시지가 도착하면 설치 완료입니다. 터미널은 그 뒤 닫아도 됩니다.

## Important

- **PC를 끄거나 절전 상태로 두면 검사하지 못합니다.**
- 터미널은 닫아도 되지만, 로그아웃하면 중단되고 다시 로그인하면 자동 시작됩니다.
- 검사에 사용하는 전용 Chrome 창은 닫지 않는 편이 좋습니다.
- 1/3/5분은 전체 검사가 끝난 뒤의 대기 시간입니다. 공개 날짜나 선택한 극장이 많으면 실제 확인 간격은 더 길어집니다.
- CGV가 접근을 제한하면 우회하지 않고 6시간 동안 검사를 중단합니다.

상세 설정 예시는 [.env.example](./.env.example)에 있습니다.
