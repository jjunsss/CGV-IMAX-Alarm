# CGV IMAX Alarm

센텀시티 또는 용산아이파크몰 IMAX의 **새 날짜·새 상영 회차**를 확인해 Slack으로 알려주는 알림 도구입니다.

> 현재 설치 방식은 **Linux 데스크톱 전용**입니다. `systemd --user`와 GUI Google Chrome을 사용하며 Windows/macOS는 아직 지원하지 않습니다.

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

### 4. 설치 중 기능 선택

`./setup.sh`가 묻는 항목에 번호나 값을 입력하면 됩니다.

| 항목 | 입력 | 동작 |
| --- | --- | --- |
| 극장 | `1` 센텀 / `2` 용산 / `3` 둘 다 | 선택한 극장의 IMAX 회차 감시 |
| 검사 주기 | `1` 1분 / `2` 3분 / `3` 5분 | 전체 검사가 끝난 뒤 선택한 시간만큼 대기 |
| 영화 | 영화 제목 일부 또는 Enter | 키워드가 비어 있으면 모든 IMAX 영화 감시 |
| Slack | Webhook URL | 선택한 Slack 채널로 알림 전송 |

개인 사용은 **5분 주기**를 권장합니다. 설정을 바꾸려면 `./setup.sh`를 다시 실행하면 됩니다.

설치 스크립트가 현재 공개된 회차를 기준 상태로 저장한 뒤 백그라운드 서비스를 시작합니다. 마지막에 Slack 테스트 메시지가 도착하면 설치 완료입니다. 터미널은 그 뒤 닫아도 됩니다.

## CGV 이용 시 주의

이 프로젝트는 CGV가 제공하거나 승인한 공식 API 클라이언트가 아닙니다. CGV 웹페이지에서 사용하는 정보를 개인 알림 목적으로 읽으며 로그인, 좌석 선택, 예매, 결제, 포인트 적립은 하지 않습니다.

[CGV 이용약관](https://cgv.co.kr/mem/login?nmbrAtktFlag=N)은 매크로를 이용한 티켓 구매·포인트 부정취득·게시물 작성을 금지합니다. 이 도구는 해당 기능을 포함하지 않지만, [CGV robots.txt](https://cgv.co.kr/robots.txt)는 일반 자동 수집기의 접근을 허용하지 않으므로 반복 조회가 승인된 사용이라고 보장할 수 없습니다.

- 개인 용도로 한 PC에서 한 개만 실행하고 5분 주기를 권장합니다.
- CAPTCHA, HTTP 403/429 또는 접근 제한을 우회하지 마세요.
- 프로그램은 접근 제한을 감지하면 자동으로 6시간 동안 중단합니다.
- 이용약관과 사이트 정책은 바뀔 수 있으므로 사용자가 최신 내용을 확인해야 합니다.

## Important

- **PC를 끄거나 절전 상태로 두면 검사하지 못합니다.**
- 터미널은 닫아도 되지만, 로그아웃하면 중단되고 다시 로그인하면 자동 시작됩니다.
- 검사에 사용하는 전용 Chrome 창은 닫지 않는 편이 좋습니다.
- 1/3/5분은 전체 검사가 끝난 뒤의 대기 시간입니다. 공개 날짜나 선택한 극장이 많으면 실제 확인 간격은 더 길어집니다.
- CGV가 접근을 제한하면 우회하지 않고 6시간 동안 검사를 중단합니다.

상세 설정 예시는 [.env.example](./.env.example)에 있습니다.
