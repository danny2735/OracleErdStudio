# Oracle ERD Studio

별도 백엔드 서버 없이 **무료 정적 웹 호스팅 + Google Drive 파일 권한(편집자/뷰어)**만으로 팀과 함께 사용할 수 있는 **Oracle 특화 웹 ERD 모델러**입니다.

## 주요 기능
- **완전 무서버 Google Drive 직결**: 정적 웹페이지 하나로 Google Drive의 `.erd.json` 파일을 직접 열기·자동저장·공유, 5초 자동 변경 감지 및 `headRevisionId` 기반 동시 수정 충돌 방지, Google Drive 공유 권한(`canEdit`) 기반 편집자/열람 전용 자동 적용
- **Oracle 특화 SQL Import / Export**: `COMMENT ON TABLE`, `COMMENT ON COLUMN`, `ALTER TABLE ADD CONSTRAINT (PK/FK/UK)`, `CREATE [UNIQUE] INDEX`, `GENERATED AS IDENTITY`, `VARCHAR2(n BYTE/CHAR)`, `NUMBER(p,s)`, `TABLESPACE`/`STORAGE` 물리 옵션 안전 파싱, 다중 `.sql` 파일 증분 추가 및 파일 간 FK 자동 연결
- **격자형 ERD 캔버스**: `별칭(Comment) → 물리명 → 타입 → NN` 칸 분리 표시, 식별(실선)/비식별(점선) Crow's Foot 관계선, FK 자동 생성 및 타입 동기화, Dagre 자동 정렬, Undo/Redo, 검색
- **문서·이미지 내보내기**: PNG/SVG 이미지, HTML/Markdown/Excel CSV 테이블 정의서, 로컬 `.erd.json` 백업

## 문서 안내
- 사용자 매뉴얼 (Markdown): [`docs/USER_MANUAL.md`](./docs/USER_MANUAL.md)
- 사용자 매뉴얼 (스크린샷 포함 PDF): [`docs/Oracle_ERD_Studio_User_Manual.pdf`](./docs/Oracle_ERD_Studio_User_Manual.pdf)
- 무료 정적 호스팅 배포 & Google Drive 설정 가이드: [`docs/DEPLOY_AND_GOOGLE_DRIVE.md`](./docs/DEPLOY_AND_GOOGLE_DRIVE.md)

## 로컬 개발 & 빌드

```powershell
npm.cmd install
npm.cmd run dev     # 개발 서버 (http://localhost:5173)
npm.cmd run test    # 단위 테스트 (Oracle DDL + Google Drive 동기화)
npm.cmd run build   # 정적 배포용 번들 생성 (apps/web/dist)
```
