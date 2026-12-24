# 주일 출석부 자동 알림

## Cloudflare 발송 Worker

관리자 화면은 요청 저장 직후 `bujeon56-push.bujeon56.workers.dev`에 요청 ID와 Firebase ID 토큰을 전달합니다. Worker는 Firestore 권한으로 요청을 조회하고 저장된 내용과 대상만 사용합니다. 기존 GitHub 작업은 대기 요청을 처리하는 예비 경로입니다. 양쪽 모두 발송 전 해당 요청을 선점합니다. 자동 알림은 같은 반과 날짜의 발송 기록을 공유합니다.

발송 코드 변경 시 저장소 루트에서 다음 명령을 실행합니다. 홈페이지와 별도로 배포합니다.

```sh
npm ci --prefix push-worker
node --test push-worker/index.test.mjs
npx wrangler deploy --config push-worker/wrangler.jsonc
```

Worker 비밀값은 FIREBASE_WEB_API_KEY, REMINDER_EMAIL, REMINDER_PASSWORD, PUSH_VAPID_PUBLIC_KEY, PUSH_VAPID_PRIVATE_KEY입니다. Cloudflare 전용 계정은 reminderSenders에만 등록합니다. Worker 발송을 중지하려면 해당 계정의 reminderSenders 문서를 삭제합니다. GitHub 예비 작업은 아래 변수를 별도로 변경합니다.

## 운영 PWA 배포 확인

운영 주소는 https://bujeon56.bujeon56.workers.dev/ 입니다. GitHub Pages와 Cloudflare Workers는 별도로 빌드됩니다. main에 푸시한 뒤 해당 커밋의 Workers Builds 작업과 운영 주소에서 반 계정의 알림 스위치를 확인합니다.

Cloudflare에 VITE_PUSH_VAPID_PUBLIC_KEY가 없으면 앱에 포함된 공개키를 사용합니다. 키를 교체할 때는 src/api/pushNotifications.js의 defaultPublicKey와 각 빌드 환경 및 발송 작업의 공개키를 함께 갱신하고 기기에서 재등록합니다. 비공개키는 브라우저에 포함하지 않습니다.

매주 일요일 한국 시간 11시에 1부, 13시에 2부를 확인합니다. 활성 연도가 오늘과 같고, 제출 문서가 없으며, 일반 학생과 새친구 모두 출석 체크가 0명일 때만 등록된 기기에 웹 푸시를 보냅니다. 학생 이름, 결석 사유, 연락처는 알림으로 보내지 않습니다.

## 결제 연결 없이 설정하기

공개 저장소의 GitHub Actions 표준 Ubuntu 실행기와 Firebase Spark 무료 할당량을 사용합니다. 자동 알림에는 Cloud Functions 배포나 Blaze 전환이 필요 없습니다. 기존 프로젝트의 요금제와 사용량은 Firebase 콘솔에서 확인하세요.

1. Firebase Authentication에서 발송 전용 이메일·비밀번호 계정을 새로 만듭니다. 관리자나 선생님 계정을 사용하지 마세요. Firestore 콘솔에서 `reminderSenders` 컬렉션에 문서 ID를 해당 UID로 지정해 문서 하나를 만듭니다. 문서가 존재하면 권한이 생기므로 중단할 때는 문서를 삭제합니다. 이 계정을 `users`에 추가하지 않습니다.
2. 로컬 터미널에서 `npm ci --prefix functions` 후 `npx --prefix functions web-push generate-vapid-keys`로 키를 한 번만 생성합니다. 비공개 키나 비밀번호는 커밋하거나 채팅에 붙여넣지 마세요.
3. [저장소 Actions 설정](https://github.com/bujeon56-cloud/bujeon56/settings/secrets/actions)에서 아래 값을 각각 추가합니다. 처음에는 `REMINDERS_ENABLED`를 비워 둡니다.

| 위치 | 항목 | 값 |
|---|---|---|
| Secrets | REMINDER_EMAIL | 발송 계정 이메일 |
| Secrets | REMINDER_PASSWORD | 발송 계정 비밀번호 |
| Secrets | PUSH_VAPID_PRIVATE_KEY | 생성한 비공개 키 |
| Variables | PUSH_VAPID_PUBLIC_KEY | 생성한 공개 키 |
| Variables | PUSH_VAPID_SUBJECT | 운영 담당자의 실제 mailto URI |
| Variables | FIREBASE_WEB_API_KEY | 해당 Firebase 웹 앱의 공개 API 키 |
| Variables | REMINDERS_ENABLED | 준비 완료 후 true |

4. 현재 운영 규칙과 변경 사항을 대조하고 `npm run test:rules`를 통과한 뒤 `npx firebase deploy --only firestore:rules --project bujeon56-356f9`로 규칙만 배포합니다. 공개 키 설정 후 main의 GitHub Pages 배포를 실행합니다.
5. 선생님은 출석부에 로그인해 종 버튼으로 알림을 허용합니다. iPhone에서는 홈 화면에 추가한 앱으로 엽니다. 각 반은 마지막으로 등록한 한 기기에서만 수신합니다. 이전 기기에서 로그아웃해도 새 기기 등록은 유지됩니다.
6. `REMINDERS_ENABLED`를 `true`로 바꿉니다. 중지할 때는 `false`로 바꿉니다. 기본 브랜치의 Sunday attendance reminders 실행 기록에서 접수, 제외, 실패 건수를 확인합니다.

## 운영 시 유의사항

- 일요일 한국 시간 10:45와 12:45에 작업을 미리 시작해 정각까지 대기합니다. 11:00과 13:00에도 예비 작업을 시작하며 두 작업은 같은 중복 방지 기록을 사용합니다. 1부는 11:00:00부터 11:00:59까지, 2부는 13:00:00부터 13:00:59까지만 발송을 요청합니다. GitHub 예약 작업이 모두 지연되면 해당 회차를 건너뜁니다. 기기 수신 시각은 네트워크에 따라 달라질 수 있습니다. 공개 저장소는 60일 동안 활동이 없으면 예약 작업이 중지될 수 있습니다.
- 같은 날짜·목장에는 한 번만 발송을 시도합니다. 발송 직전 Firestore가 제출 및 출석 여부를 검사합니다. 중복 방지를 위해 전송 실패도 자동 재발송하지 않습니다. 중계 서버의 접수는 기기 수신 보장이 아닙니다.
- 구버전에서 저장하여 출석 요약이 없는 기록은 안전하게 건너뜁니다. 도입 전 모든 교사 기기에서 앱을 새로고침하세요.
- 자동 발송 계정은 연도, 목장, 기기 구독 정보를 읽습니다. 학생, 출석 원문, 제출 메모는 읽지 못합니다.

## 관리자 Push 메뉴

관리자가 요일에 관계없이 활성 연도의 여러 목장을 선택하고 제목과 내용을 입력해 요청합니다. 출석 여부와 관계없이 같은 기기에 한 번만 보냅니다. 자동 알림과 같은 발송 계정과 기기 구독을 사용합니다. 추가 Cloud Functions 배포는 필요 없습니다.

- Cloudflare에서 즉시 처리되지 않은 대기 요청을 Manual push 워크플로가 확인합니다. GitHub 예약 실행은 지연되거나 누락될 수 있습니다. 요청한 지 1시간이 지나면 발송하지 않습니다.
- GitHub Actions에서 Manual push → Run workflow → check로 발송 없이 설정을 확인합니다. send를 선택하면 유효한 대기 요청을 모두 처리합니다. 발송 코드 배포 시에는 설정만 확인합니다.
- 관리자가 대기 기록을 삭제하면 요청도 취소됩니다. 발송 중에는 삭제할 수 없습니다. 완료한 기록을 삭제해도 이미 보낸 알림은 회수되지 않습니다.
- GitHub 예비 작업은 MANUAL_PUSH_ENABLED가 false이면 수동 발송을 중지합니다. GitHub 자동 알림은 REMINDERS_ENABLED가 true일 때 실행됩니다. 이 변수들은 Cloudflare에는 적용되지 않습니다.
- 담당자나 활성 연도가 바뀌면 해당 대상은 제외됩니다. 접수 건수는 중계 서버가 받은 기기 수입니다. 기기 표시나 열람 여부는 확인할 수 없습니다.
- 발송 요청은 Firestore manualPushJobs에 저장됩니다. 관리자와 발송 계정이 읽을 수 있으므로 개인정보를 적지 마세요. 처리 중 중단된 요청은 중복 방지를 위해 자동으로 재발송하지 않습니다.
