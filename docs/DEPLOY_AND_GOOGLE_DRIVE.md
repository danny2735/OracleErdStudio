# 무료 정적 호스팅 배포 & Google Drive 연동 가이드 (무서버)

Oracle ERD Studio는 **백엔드 서버가 전혀 없는 100% 정적 웹 앱**입니다.
무료 정적 호스팅(GitHub Pages, Cloudflare Pages, Vercel 등)에 **최초 1회만 배포**해 두면, 이후에는 아무도 서버를 켤 필요 없이 누구나 웹 주소(URL)로 언제든 접속해 Google Drive의 `.erd.json` 파일을 열람·수정할 수 있습니다.

---

## 1단계. Google OAuth 2.0 Client ID 발급 (최초 1회)

1. [Google Cloud Console](https://console.cloud.google.com/)에 접속해 프로젝트를 생성하거나 선택합니다.
2. 좌측 메뉴 **API 및 서비스 → 라이브러리**에서 **Google Drive API**를 검색해 **사용(Enable)**을 클릭합니다.
3. **API 및 서비스 → OAuth 동의 화면**을 설정합니다.
   - 사내 Google Workspace 계정만 사용한다면 **내부**, 일반 Gmail 계정과 공유하려면 **외부**를 선택하고 테스트 사용자를 등록합니다.
   - 범위(Scope)에 `https://www.googleapis.com/auth/drive` 추가.
4. **API 및 서비스 → 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID** 선택:
   - 애플리케이션 유형: **웹 애플리케이션**
   - 승인된 자바스크립트 원본(Authorized JavaScript origins):
     - 배포할 웹 주소 추가 (예: `https://<내계정>.github.io`, `https://<프로젝트>.pages.dev`)
     - 로컬 테스트도 할 경우 `http://localhost:5173` 추가
5. 발급된 **클라이언트 ID (`xxxxx.apps.googleusercontent.com`)**를 복사합니다.

---

## 2단계. 무료 정적 웹 호스팅 배포 (택 1)

### 방법 A. GitHub Pages (자동 배포 워크플로 포함 — 가장 간편)
1. 이 프로젝트를 GitHub 저장소(`main` 브랜치)에 푸시합니다.
2. GitHub 저장소 **Settings → Secrets and variables → Actions**에서 새 Repository Secret을 추가합니다:
   - Name: `VITE_GOOGLE_CLIENT_ID`
   - Value: 1단계에서 발급받은 클라이언트 ID
3. **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 선택합니다.
4. `main` 브랜치에 푸시(또는 Actions 탭에서 수동 실행)하면 `.github/workflows/deploy-pages.yml`이 자동으로 빌드·배포하여 `https://<계정>.github.io/<저장소명>/` 주소가 생성됩니다.

### 방법 B. Cloudflare Pages / Vercel / Netlify
1. 저장소를 연결하거나 `npm.cmd run build`로 생성된 `apps/web/dist` 폴더를 업로드합니다.
2. 빌드 설정:
   - Build command: `npm run build`
   - Output directory: `apps/web/dist`
   - Environment variable: `VITE_GOOGLE_CLIENT_ID = <발급받은 Client ID>`

> **Tip**: 환경변수(`VITE_GOOGLE_CLIENT_ID`)를 배포 설정에 넣어두면, 팀원들은 웹 주소에 접속했을 때 Client ID를 따로 입력할 필요 없이 바로 **[Google 계정으로 로그인]**만 누르면 됩니다.

---

## 3단계. 팀원과 ERD 파일 공유하기 (편집자 / 뷰어 권한)

1. 배포된 웹 주소에 접속 → 상단 **[Google Drive]** → **[Google 계정으로 로그인]**
2. **[Drive에 저장]**으로 `.erd.json` 파일을 생성합니다. (이후 수정 시 2.5초 뒤 자동 저장)
3. **[Drive 공유 관리]** 버튼을 눌러 Google Drive 공유 창에서 팀원을 추가합니다:
   - 수정 권한이 필요한 사람: **편집자 (Editor)**
   - 열람만 허용할 사람: **뷰어 (Viewer)**
4. **[팀 접속 링크 복사]** 버튼으로 `?fileId=<DRIVE_FILE_ID>` 링크를 팀원에게 전달합니다.
5. 팀원이 링크에 접속해 Google 로그인을 하면:
   - **편집자**: 수정·자동 저장·3초 자동 3-Way 병합 동기화
   - **뷰어**: 자동으로 **열람 전용(Viewer)** 모드로 열리며, 3초마다 최신 내용이 자동 반영되고 수정은 UI와 Google Drive API 양쪽에서 차단됩니다.

---

## 4단계. Google Drive "연결된 앱 (더블클릭 / 새로 만들기)" 설정 (draw.io 방식)

이 설정을 완료하면 팀원에게 `?fileId=...` 링크를 따로 복사해 주지 않아도, **Google Drive에서 `.erd.json` 파일을 더블클릭**하거나 **우클릭 → 연결 앱 → Oracle ERD Studio**로 바로 열 수 있습니다.

### 4-1. `drive.install` 권한 범위 추가
1. [Google 인증 플랫폼 → 데이터 액세스(Scopes)](https://console.cloud.google.com/auth/scopes) 이동
2. **[범위 추가 또는 삭제]** 클릭 → `drive.install` 검색 → **`https://www.googleapis.com/auth/drive.install`** 체크 → **[업데이트]** → **[저장]**
   *(이 범위가 있어야 사용자가 웹 앱에 로그인할 때 본인의 Google Drive "연결 앱" 목록에 Oracle ERD Studio가 자동 등록됩니다.)*

### 4-2. Google Drive API → Drive UI 통합(Drive UI Integration) 구성
1. Google Cloud Console에서 **API 및 서비스 → 사용 설정된 API 및 서비스 → Google Drive API** 클릭
2. 상단 탭에서 **Drive UI 통합 (Drive UI Integration)** 선택 후 아래 값 입력:
   - **애플리케이션 이름**: `Oracle ERD Studio`
   - **간단한 설명**: `Oracle SQL DDL & Collaborative ERD Modeler`
   - **애플리케이션 아이콘**: 프로젝트의 `docs/drive-ui-icons/` 폴더에 생성된 `icon-128.png`, `icon-64.png`, `icon-32.png`, `icon-16.png` 업로드
   - **열기 URL (Open URL)**: `https://danny2735.github.io/OracleErdStudio/`
   - **기본 MIME 유형**: `application/json`
   - **기본 파일 확장자**: `erd.json`
   - **새로 만들기(Creating files) 체크**: ✅ 체크
   - **새로 만들기 URL (New URL)**: `https://danny2735.github.io/OracleErdStudio/`
   - **새 문서 설명**: `Oracle ERD 모델 (.erd.json)`
3. 하단 **[제출(Submit)]** 클릭!

### 4-3. 사용 방법
1. 사용자가 `https://danny2735.github.io/OracleErdStudio/`에 접속해 **[Google 계정으로 로그인]**을 1회 진행하면 Google Drive의 연결된 앱으로 등록됩니다. *(기존 로그인 세션이 있었다면 로그아웃/시크릿 창 또는 새로고침 후 재로그인으로 `drive.install` 권한을 한 번 승인해 주세요.)*
2. 이후 **Google Drive**에서:
   - 기존 `.erd.json` 파일 **더블클릭** 또는 **우클릭 → 연결 앱 → Oracle ERD Studio** → 자동으로 해당 파일 열림!
   - 폴더 안에서 **[+ 신규 → 더보기 → Oracle ERD Studio]** → 해당 폴더 안에 새 `.erd.json` 파일 자동 생성!

