# Liquorseum

React·Next.js App Router·TypeScript·PostgreSQL 기반 애플리케이션이다. 미니어처 주류를 디자인별로 찾아보고 개인 소장품과 찜 목록에 기록할 수 있다.

## Windows 실행기

이 저장소는 공개되어 있어 GitHub 로그인 없이 내려받을 수 있다. Git이 설치되어 있으면 아래 명령으로 복제한다. ZIP으로 받으려면 GitHub의 **Code → Download ZIP**을 선택하고 압축을 푼다.

```powershell
git clone https://github.com/repi-hs/Liquorseum.git
cd Liquorseum
```

Node.js 24(npm 포함)와 PostgreSQL 18을 설치하고 저장소 루트의 [Start Liquorseum.cmd](Start%20Liquorseum.cmd)를 더블클릭한다. 실행기는 저장소 최상위를 기준으로 실행하며, 첫 실행에서 `.env.local`, 잠금 파일에 따른 npm 패키지, 프로젝트 전용 PostgreSQL 클러스터와 스키마를 준비한다. 실행기 창에 `Liquorseum 실행 중`이 표시되면 브라우저에서 `http://127.0.0.1:3000`에 직접 접속한다.

종료하려면 실행기 창에서 **Enter**를 누르거나 **X 버튼**으로 창을 닫는다. 앱 서버와 실행기가 시작한 DB를 종료한다. 별도로 시작한 DB는 계속 실행된다. 프로젝트 DB는 `127.0.0.1:55439`에서 실행하며 데이터는 `.data/pg-local`에 저장한다. PostgreSQL을 다른 위치에 설치했다면 `LIQUORSEUM_PG_BIN`에 해당 설치의 `bin` 폴더를 지정한다.

다른 PC에서 새로 준비한 카탈로그는 빈 상태로 시작한다. 관리자 기능이 필요하면 실행기를 켜 둔 채 다른 PowerShell에서 저장소 최상위 폴더로 이동하여 [관리자 계정 생성](#관리자-계정-생성) 명령을 한 번 실행한다.

별도의 PostgreSQL을 사용할 경우 `.env.local`의 `DATABASE_URL`을 설정하고 아래 수동 절차로 스키마를 준비한 뒤 실행기를 사용한다. 패키지는 `package-lock.json`으로 재현한다. 의존성 잠금 파일이 변경된 코드를 받은 뒤에는 저장소 최상위에서 `npm.cmd ci`를 실행한다. `.env.local`, `.data`, `node_modules`, `.next`는 각 PC의 로컬 경로다.

## 기능 시험

1. **도감 채우기.** 처음 실행한 도감은 비어 있다. 아래 [관리자 계정 생성](#관리자-계정-생성) 절차로 계정을 만든 뒤 로그인한다. `관리` 메뉴에서 개수를 2로 지정하고 `실험 항목 추가`를 누른다. 홈에 나타난 두 항목 중 하나의 이름을 확인한다.
2. **사진 갤러리.** 관리자로 항목의 수정 화면을 열어 서로 다른 사진 두 장을 추가한다. 그중 한 장을 대표로 지정하고 저장한다. 공개 목록의 대표 사진을 확인하고 상세에서 화살표나 썸네일로 다른 사진을 연다. 휴대전화에서는 사진을 좌우로 밀 수 있다.
3. **소장과 찜.** 관리자 계정에서 로그아웃하고 일반 회원으로 가입한 뒤 로그인한다. 홈에서 첫 항목의 이름을 검색해 상세의 Collect를 누른다. 다른 항목은 Wish를 누른다. 마이페이지의 내 소장품과 찜 목록에 각각 선택한 항목이 있는지 확인한다.
4. **소장 여부로 검색하기.** 공개 도감의 전체 보기에서 `소장한 항목 제외`를 켠다. 소장한 항목이 사라지고 찜만 한 항목은 남는다. 제외 조건을 끄면 두 항목이 다시 보인다.

## 실행 환경

- Node.js 24, npm
- PostgreSQL 18
- 업로드 파일을 보관할 영속 디렉터리

명령은 `package.json`이 있는 저장소 최상위 폴더에서 실행한다.

프로젝트 전용 DB만 수동으로 시작하려면 `powershell -ExecutionPolicy Bypass -File scripts/local-db.ps1 start -Initialize`를 실행하고, 종료하려면 `powershell -ExecutionPolicy Bypass -File scripts/local-db.ps1 stop`을 실행한다. 실행 정책 옵션은 해당 프로세스에만 적용한다. 로컬 개발 클러스터는 127.0.0.1 접속과 trust 인증을 사용한다.

```powershell
npm.cmd ci
if (!(Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

`.env.local`의 `DATABASE_URL`에 새 빈 데이터베이스의 접속 주소를 지정한다. 예시 주소는 이 프로젝트의 로컬 개발용 PostgreSQL 포트 55439를 사용한다.

| 환경변수 | 용도 |
| --- | --- |
| `DATABASE_URL` | PostgreSQL 연결 주소 |
| `SESSION_SECURE` | HTTPS 환경은 `true`, 로컬 HTTP 개발 환경은 `false` |
| `UPLOAD_DIR` | 원본·목록용·상세용 이미지 디렉터리. 기본값은 `.data/uploads` |
| `ADMIN_USERNAME` | 관리자 생성 명령에 사용할 이름. 설정하면 명령줄의 계정 이름보다 우선한다. |
| `ADMIN_PASSWORD` | 관리자 생성 명령에 사용할 비밀번호. 12자 이상, UTF-8 72바이트 이하 |

수동으로 설치할 때는 실행 중인 개발 DB에 스키마를 적용한 뒤 앱을 시작한다.

```powershell
npm.cmd run db:init
npm.cmd run dev
```

브라우저에서 `http://127.0.0.1:3000`을 연다.

### 관리자 계정 생성

개발 DB와 스키마를 준비한 뒤 관리자 계정이 필요할 때 한 번 실행한다. 앱이 실행 중이면 같은 저장소에서 PowerShell 창을 하나 더 연다. 다음 예시는 `local-admin`을 생성한다.

```powershell
$secret = Read-Host '관리자 비밀번호 (12자 이상, UTF-8 72바이트 이하)' -AsSecureString
try {
    $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    npm.cmd run admin:create -- local-admin
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
}
```

관리자 생성 명령은 같은 이름의 기존 계정을 덮어쓰지 않는다. 사용자 비밀번호는 bcrypt로 저장하고 로그인 세션 토큰의 해시와 만료일은 PostgreSQL에서 관리한다.

## 검증 명령

`npm.cmd run lint`는 앱, 스크립트, 테스트 코드에 Next.js·React·TypeScript용 ESLint 규칙을 적용한다.

`npm.cmd run typecheck`는 필요한 Next.js 타입 파일을 생성한 뒤 검사하므로, 새 PC에서 의존성을 설치한 직후에도 실행할 수 있다. `next-env.d.ts`와 `.next/`의 타입 파일은 자동 생성물이므로 Git에 포함하지 않는다.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd start
```

DB 통합 테스트와 격리 HTTP 검사는 이름이 `_test`로 끝나는 전용 DB를 사용한다. 프로젝트 기본 클러스터를 쓰는 새 PC에서는 다음 명령으로 클러스터를 시작하고 `liquorseum_test`를 한 번 생성한다. 이 DB가 이미 있으면 생성 단계는 건너뛴다.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/local-db.ps1 start -Initialize
$pgBin = $env:LIQUORSEUM_PG_BIN
if (!$pgBin) {
    $pgBin = @('.data/pgsql/bin', "$env:ProgramFiles/PostgreSQL/18/bin") |
        Where-Object { Test-Path (Join-Path $_ 'createdb.exe') } | Select-Object -First 1
}
$createDb = if ($pgBin) { Join-Path $pgBin 'createdb.exe' } else { 'createdb.exe' }
& $createDb -h 127.0.0.1 -p 55439 -U liquorseum liquorseum_test
```

검사를 실행할 PowerShell에서 `TEST_DATABASE_URL`을 설정한다. 이 값이 비어 있으면 `npm.cmd test`는 DB 통합 검사를 건너뛴다. 별도 PostgreSQL 서버를 쓰면 그 서버의 테스트 DB 주소를 지정한다. 접속 계정에는 해당 DB 안에 임시 스키마를 만들 권한이 필요하다. 기본 클러스터에서는 위 명령을 실행한 `liquorseum` 계정이 테스트 DB의 소유자다.

```powershell
$env:TEST_DATABASE_URL='postgresql://liquorseum@127.0.0.1:55439/liquorseum_test'
npm.cmd test
```

`tests/http.smoke.ts`는 로컬 앱과 같은 `.env.local`의 개발 DB를 사용하며, 임시 항목을 생성하고 검사 후 정리한다. 새 PC에서는 먼저 위의 관리자 생성 절차를 완료하고 로컬 앱을 실행한다. 생성한 계정의 이름과 비밀번호를 아래 환경변수로 전달한다. `TEST_ADMIN_USERNAME`을 생략하면 `local-admin`을 사용한다.

```powershell
$env:ALLOW_LOCAL_HTTP_TESTS='1'
$env:TEST_ADMIN_USERNAME='local-admin'
$secret = Read-Host '검사에 사용할 관리자 비밀번호' -AsSecureString
try {
    $env:TEST_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $secret).Password
    node --env-file=.env.local --conditions=react-server --import tsx tests/http.smoke.ts
} finally {
    Remove-Item Env:TEST_ADMIN_PASSWORD, Env:TEST_ADMIN_USERNAME, Env:ALLOW_LOCAL_HTTP_TESTS -ErrorAction SilentlyContinue
    $secret.Dispose()
}
```

아래 두 HTTP 검사는 각각 테스트 DB 안의 임시 스키마와 별도 앱 프로세스를 사용한다. 관리자 도구 검사는 전체 삭제·실험 항목 생성·비활성 및 비관리자 권한을 확인한다. 정정·추가 요청 검사는 포트 3011에서 회원의 접수, 관리자의 처리, 회원별 이력 조회를 함께 확인한다. `npm.cmd run build` 후 `TEST_DATABASE_URL`을 설정한 PowerShell에서 실행한다.

```powershell
node --import tsx tests/admin-http.smoke.ts
node --import tsx tests/corrections-and-additions-http.smoke.ts
```

## 이미지 저장

업로드는 JPEG·PNG·WebP를 지원하며 장당 10MiB를 검증한다. 원본과 함께 최대 512×512 목록용 WebP, 최대 1600×1600 상세용 WebP를 생성한다. 관리자는 등록·수정 화면에서 썸네일을 확인하고 사진을 추가하거나 개별 삭제하며 대표 사진을 지정한다. 공개 목록은 대표 사진을 표시하고, 공개 상세에서는 화살표·썸네일·모바일 스와이프로 사진을 넘겨 볼 수 있다.

이미지 파일은 `UPLOAD_DIR`에, 파일 참조는 PostgreSQL에 저장한다. Node.js 서버는 이 디렉터리를 읽고 쓸 수 있어야 한다. 빌드 결과와 업로드 디렉터리는 별도로 관리하며, 배포나 서버 재시작 시 영속 디렉터리를 다시 연결한다. 전체 폼 요청 크기는 Next.js 설정에서 100MB로 제한한다.

사진은 원본과 표시용 파일을 준비한 뒤 DB 트랜잭션으로 항목에 연결한다. 신규 등록의 커밋 응답이 끊기면 이번 요청에 발급한 항목 ID를 조회한다. 항목이 있으면 등록 성공으로 처리하고, 없으면 새 파일을 정리한다. 조회까지 실패하면 새 파일을 보존하고 서버 로그에 항목 ID를 남긴다. 관리자는 다시 등록하기 전에 도감을 확인한다.

기존 항목의 사진 변경을 정상적으로 저장하면 해당 항목에서 제거한 파일을 정리한다. 커밋 응답이 끊기면 PostgreSQL에서 해당 트랜잭션의 상태를 확인한다.

- 커밋이 확인되면 저장 성공으로 처리하고 항목에서 제거한 파일을 정리한다.
- 롤백이 확인되면 저장 실패를 알리고 이번 요청에서 올린 파일만 정리한다.
- 결과를 확인할 수 없으면 기존 사진과 이번 업로드 파일을 모두 보존한다. 관리자는 수정 화면의 `최신 내용 보기`로 현재 정보를 확인한 뒤 다시 저장할지 결정한다.

DB 장애로 복구 시점에 남겨 둔 파일은 DB 연결이 복구된 뒤 사진 참조와 대조한다.

## 주요 경로

| 경로 | 기능 |
| --- | --- |
| `/` | 최근 등록된 미니어처와 전체 보기 |
| `/search` | 공개 도감 전체 보기, 이름·회사 검색, 카테고리 필터와 정렬 |
| `/items/[id]` | 미니어처 상세 |
| `/login` | 일반 회원·관리자 공통 로그인 |
| `/signup` | 일반 회원가입 |
| `/collection` | 로그인한 본인의 소장품 목록 |
| `/wishlist` | 로그인한 본인의 찜 목록 |
| `/corrections/guide` | 정정할 미니어처를 찾는 안내 |
| `/items/[id]/correction` · `/corrections` | 미니어처 정보 정정 요청 · 본인의 정정 요청 이력 |
| `/admin/corrections` | 관리자 정정 요청 검토·처리 |
| `/additions/new` · `/additions` | 미니어처 추가 요청 · 본인의 요청 이력 |
| `/admin/additions` | 관리자 추가 요청 검토·등록 |
| `/items/new` | 관리자 등록 |
| `/items/[id]/edit` | 관리자 수정·삭제 |
| `/media/[key]` | DB에 등록된 이미지 제공 |

일반 회원은 로그인 화면의 회원가입 링크로 가입한다. 아이디는 영문·숫자·밑줄 3~30자이며 대소문자를 구분한다. 비밀번호는 12자 이상, UTF-8 72바이트 이하로 입력하고 확인란에 다시 입력한다. 가입 완료 후 로그인 화면으로 이동한다. MVP는 이메일 수집·인증 및 비밀번호 재설정 없이 아이디·비밀번호 가입을 제공한다.

입력 검사를 통과한 가입 시도는 접속 IP별로 첫 요청부터 60초 동안 최대 10회 허용한다. 중복 아이디 제출도 횟수를 사용하며, 초과 시 남은 대기 시간을 표시한다. 서로 다른 IP의 제한은 독립적이며 같은 공인 IP를 공유하는 네트워크에서는 횟수를 함께 사용한다. 기본 Windows 실행기는 제한 테이블을 자동 준비한다. 사용자 지정 DB는 업데이트 후 `npm.cmd run db:init`으로 추가 테이블을 적용한다.

`npm.cmd run dev`·`npm.cmd start`는 `scripts/server.mjs`에서 실제 소켓 IP를 확인하고 서명한 뒤 Next.js에 전달한다. 외부에서 제출한 IP 헤더는 가입 제한에 사용하지 않는다. 서버가 생성한 검증 정보가 없으면 가입을 중단하므로 `next dev`·`next start`를 직접 실행하지 않는다. 현재 구성은 직접 접속 기준이며, 리버스 프록시 뒤에 배포할 때는 실제 이용자 IP를 전달할 신뢰 경계를 별도로 구성한다. 프록시 구성 전에는 프록시의 소켓 IP가 기준이 된다.

로그인한 회원의 아이디와 Logout을 상단 메뉴에 표시한다. 768px 이하에서는 상단 오른쪽의 메뉴 버튼에서 로그인 또는 회원 메뉴를 연다. 관리자 도구에서 실험 항목 생성과 확인 문구를 입력하는 전체 삭제를 실행할 수 있다. 미니어처 등록·수정·삭제 요청은 서버에서 관리자 세션을 확인하며, 일반 회원의 관리 화면·작업 접근은 안내와 함께 홈으로 이동한다.

상단 `마이페이지`를 열면 `내 소장품` 탭이 기본으로 표시된다. 상세 화면의 Collect 버튼으로 소장 등록·해제를 실행하며, 등록한 항목은 홈·검색 결과에 `소장 중`으로 표시된다. 수량·구매 가격·구매일은 기록하지 않는다. Wish 버튼으로 찜 등록·해제를 실행하면 `찜 목록` 탭에서 최근에 찜한 순서로 볼 수 있다. 두 목록은 로그인한 본인에게만 보이며 각각 관리한다. 기본 실행기는 관계 테이블을 자동 준비하며, 사용자 지정 DB는 업데이트 후 `npm.cmd run db:init`을 실행한다.

소장품 HTTP 검사는 전용 `TEST_DATABASE_URL`을 지정한 뒤 `node --import tsx tests/collection-http.smoke.ts`로 실행한다. 테스트는 포트 3004와 임시 DB 스키마를 사용한다.

내 소장품과 찜 목록에서 이름·회사명 검색과 카테고리 필터를 함께 사용할 수 있다. 찜 목록 HTTP 검사는 같은 전용 테스트 DB를 지정한 뒤 `node --import tsx tests/wishlist-http.smoke.ts`로 실행한다. 포트 3010과 별도 임시 스키마를 사용한다.

## 정보 정정 요청

미니어처 상세의 `정보 정정 요청`에서 정정할 항목, 제안 값, 사유를 제출한다. 근거가 있으면 HTTP 또는 HTTPS 링크를 입력한다. 마이페이지의 `내 정정 요청`에서 본인의 요청 상태, 제안 값, 처리 시점의 실제 반영값과 처리 사유를 확인한다.

관리자는 `관리 → 정보 정정 요청 관리`에서 접수 당시 값과 현재 값, 제안 및 근거를 비교한다. 실제 정보는 기존 미니어처 수정 화면에서 저장한 뒤 요청을 `반영`으로 처리한다. 제안과 다른 값을 반영하거나 `미반영`을 선택할 때는 사유를 입력한다.

기본 Windows 실행기는 정정 요청 테이블을 자동으로 준비한다. 사용자 지정 DB에서는 업데이트 후 `npm.cmd run db:init`을 실행한다.

## 미니어처 추가 요청

회원은 공개 검색의 `미니어처 추가 요청` 또는 `마이페이지 → 내 추가 요청`에서 병의 이름과 특징을 보낸다. 제품 정보나 사진을 확인할 수 있는 링크도 첨부할 수 있다. 관리자는 `관리 → 미니어처 추가 요청 관리`에서 요청을 열고, `도감에 등록`을 눌러 정보를 확인한 뒤 공개한다. 미반영할 경우 사유를 작성한다. 요청자는 `내 추가 요청`에서 등록된 병이나 미반영 사유를 확인한다.

기본 Windows 실행기는 실행 시 추가 요청 테이블을 준비한다. 사용자 지정 DB에서는 `npm.cmd run db:init`을 실행한다.

## 검색과 카테고리 필터

홈에서 `전체 보기`를 선택하면 공개 도감 전체를 페이지 단위로 탐색할 수 있다. `Search` 탭에서 이름·회사명을 검색하고 `Category` 탭에서 분류를 선택할 수 있다. 결과에는 현재 조건에 맞는 총 항목 수가 표시된다. 기본값은 최근 등록순이며, 등록 순서·이름·찜 인원수·소장 인원수를 기준으로 정렬할 수 있다.

공개 목록과 상세에는 해당 미니어처를 찜한 사람 수와 소장한 사람 수가 각각 표시된다. 비로그인 이용자도 인원수를 볼 수 있다. 회원의 찜·소장 목록은 마이페이지에서 본인만 열람할 수 있다.

`내 소장품`에서는 이름 또는 회사명과 카테고리를 함께 지정할 수 있다. 카테고리 옆 숫자는 본인 소장품 전체의 분류별 개수다. 페이지 이동 시 두 조건을 유지하고, `조건 초기화`를 누르면 전체 소장품 목록으로 돌아간다. 검색 결과가 없는 상태와 소장품을 아직 등록하지 않은 상태를 구분해 안내한다.

## 프로젝트 구성

- `src/`: 화면·컴포넌트·서버 코드
- `public/`: 공개 이미지 자산
- `db/`: DB 스키마
- `scripts/`: 실행·DB 관리 스크립트
- `tests/`: 자동 검증
- `Start Liquorseum.cmd`: Windows 로컬 실행기

`.env.local`, `.data`, `node_modules`, `.next`와 로그는 PC별 로컬 파일이며 업로드 대상에서 제외한다.
