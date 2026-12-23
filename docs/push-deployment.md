# 주일 출석부 자동 알림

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
5. 선생님은 새 버전의 출석부에 로그인해 종 버튼으로 기기별 알림을 허용합니다. iPhone에서는 홈 화면에 추가한 앱으로 엽니다. 로그아웃하면 구독이 해제됩니다. 기존 기기는 새 방식으로 다시 등록해야 합니다.
6. `REMINDERS_ENABLED`를 `true`로 바꿉니다. 중지할 때는 `false`로 바꿉니다. 기본 브랜치의 Sunday attendance reminders 실행 기록에서 접수, 제외, 실패 건수를 확인합니다.

## 운영 시 유의사항

- 일요일 한국 시간 10:45와 12:45에 작업을 미리 시작해 정각까지 대기합니다. 11:00과 13:00에도 예비 작업을 시작하며 두 작업은 같은 중복 방지 기록을 사용합니다. 1부는 11:00:00부터 11:00:59까지, 2부는 13:00:00부터 13:00:59까지만 발송을 요청합니다. GitHub 예약 작업이 모두 지연되면 해당 회차를 건너뜁니다. 기기 수신 시각은 네트워크에 따라 달라질 수 있습니다. 공개 저장소는 60일 동안 활동이 없으면 예약 작업이 중지될 수 있습니다.
- 같은 날짜·목장·기기에는 한 번만 발송을 시도합니다. 발송 직전 Firestore가 제출 및 출석 여부를 검사합니다. 중복 방지를 위해 전송 실패도 자동 재발송하지 않습니다. 중계 서버의 접수는 기기 수신 보장이 아닙니다.
- 구버전에서 저장하여 출석 요약이 없는 기록은 안전하게 건너뜁니다. 도입 전 모든 교사 기기에서 앱을 새로고침하세요.
- 자동 발송 계정은 연도, 목장, 기기 구독 정보를 읽습니다. 학생, 출석 원문, 제출 메모는 읽지 못합니다.

## 별도 기능인 기존 수동 발송 서버

아래는 기존 관리자 수동 발송 방식에만 해당합니다. 자동 알림과 구독 저장소가 다르며 무료 자동 알림 설정에서는 실행하지 않습니다.

PWA 화면은 기존 GitHub Pages에 배포합니다. 푸시 발송과 관리자 수정 이력에는 별도의 Firebase 배포가 필요합니다.

1. Firebase 프로젝트에 Cloud Functions 배포 권한과 Blaze 요금제가 있는지 확인합니다.
2. `npm ci --prefix functions`로 발송 함수의 의존성을 설치합니다.
3. `npx --prefix functions web-push generate-vapid-keys`로 VAPID 키 쌍을 생성합니다. `PUSH_VAPID_PUBLIC_KEY`와 유효한 지원 연락처 URI인 `PUSH_VAPID_SUBJECT`를 Functions 배포 환경에 설정합니다. 개인 키는 `npx firebase functions:secrets:set PUSH_VAPID_PRIVATE_KEY`로 등록합니다.
4. `npx firebase deploy --only firestore:rules,functions`로 이력 접근 규칙과 발송 함수를 배포한 다음 PWA 화면을 배포합니다.
5. 테스트용 반 계정으로 설치된 PWA에서 종 모양 버튼을 누르고 알림을 허용합니다. 관리자 화면에서 해당 목장에 테스트 메시지를 보내 앱이 닫힌 상태와 알림 클릭을 확인합니다. 전체 발송과 미제출 발송은 테스트용 반을 나눠 대상이 올바른지 확인합니다.

현재 전체 발송 범위는 선택한 연도에 반이 배정된 선생님입니다. 발송 화면의 성공 건수는 푸시 중계 서버가 접수한 기기 수입니다. 아이폰에서는 홈 화면에 설치한 앱을 열고 직접 알림을 허용해야 합니다.
