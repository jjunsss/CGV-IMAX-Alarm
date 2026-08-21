# Security

`SLACK_WEBHOOK_URL`은 비밀번호처럼 취급하세요.

- Webhook URL을 이슈, 커밋, 로그 또는 화면 캡처에 포함하지 마세요.
- 실수로 공개했다면 Slack에서 해당 Webhook을 즉시 폐기하고 새로 만드세요.
- `.env`와 `data/`는 Git에서 제외됩니다.

보안 문제는 공개 이슈에 비밀값을 남기지 말고 저장소 소유자에게 비공개로 알려주세요.
