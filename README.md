# 404_New_Munsan · 문산 정보동아리 부스

HTML, CSS, JavaScript로 만든 정적 부스 앱입니다. 로그인 후 미니게임과 외부 체험을 열 수 있습니다. 여러 PC에서 계정, 접속 현황, 랭킹, 이름 방명록과 온라인 오목을 공유합니다.

## 로컬 실행

저장소 루트에서 `python -m http.server 8000`을 실행하고 브라우저로 `http://localhost:8000`을 엽니다. 체험을 시작하려면 Supabase 연결과 부스 로그인이 필요합니다.

## Supabase 연결

1. 새 프로젝트라면 Supabase SQL Editor에서 [기본 스키마](supabase/schema.sql) 전체를 한 번 실행합니다. 이어서 [체험 완료·이름 방명록 SQL](supabase/guestbook-name-only.sql), [온라인 오목 SQL](supabase/omok.sql)을 각각 실행합니다. 기존 프로젝트에는 최신 방명록 SQL과 오목 SQL만 적용합니다. 기존 편집기에서 한 파일의 전체 내용으로 바꿔 붙여넣고 실행한 뒤 다음 파일을 같은 방식으로 실행하면 됩니다.
2. 같은 SQL Editor에서 아래 예시의 비밀번호를 운영자만 아는 새 값으로 바꾼 뒤 실행합니다. 관리자 계정은 `Admin`입니다. 비밀번호는 12~64자, 최대 72바이트입니다. 비밀번호를 바꿀 때도 아래 SQL을 다시 실행하면 기존 관리자 세션이 종료됩니다.
3. [config.js](config.js)의 `SUPABASE_URL`에 프로젝트 URL을 넣고, `SUPABASE_ANON_KEY`에 공개용 `anon` 또는 `sb_publishable_…` 키를 넣습니다. Supabase 비밀 키 및 관리자 비밀번호는 정적 파일과 저장소에 넣지 마세요.
4. 부스 화면 하단의 **관리자 로그인**을 열어 계정, 기록, 방명록 메뉴가 보이는지 확인합니다.

```sql
begin;
do $$
declare
  secret text := $password$여기에_새_관리자_비밀번호_입력$password$;
begin
  if secret = '여기에_새_관리자_비밀번호_입력'
     or char_length(secret) not between 12 and 64 or octet_length(secret) > 72 then
    raise exception '새 관리자 비밀번호를 입력하세요.';
  end if;
  insert into booth.accounts (student_no, name, password_hash, admin)
  values ('Admin', 'Admin', extensions.crypt(secret, extensions.gen_salt('bf', 12)), true)
  on conflict (student_no) do update set
    password_hash = excluded.password_hash, disabled = false,
    failures = 0, locked_until = null
  where booth.accounts.admin;
  delete from booth.sessions where account_id = (select id from booth.accounts where admin and student_no = 'Admin');
end $$;
commit;
```

## GitHub Pages 배포

이 폴더의 파일을 GitHub 저장소 기본 브랜치 루트에 올립니다. 저장소의 **Settings → Pages → Deploy from a branch**에서 기본 브랜치와 `/(root)`를 선택합니다. 빈 `.nojekyll`과 상대 경로를 사용하므로 저장소 이름이 URL에 들어가는 프로젝트 페이지에서도 빌드 없이 동작합니다. [GitHub Pages 공식 설정 문서](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)

## 데이터 접근과 부스 운영

| 데이터 | 공개 키(anon)로 가능한 접근 |
| --- | --- |
| 전시, 접속자 수, 공유 랭킹 | RPC를 통한 읽기. 랭킹에는 이름 첫 글자만 표시합니다. |
| 학번·이름이 포함된 접속자 목록 | 관리자 세션으로 조회합니다. |
| 학생 계정, 접속 상태, 기록, 방명록, 전시, 좋아요, 대전 보드 | 비공개 `booth` 스키마 및 RLS로 보호합니다. 쓰기와 삭제에는 RPC의 세션·역할 검증을 적용합니다. |
| `public.booth_room_events` | `anon SELECT` 정책으로 방 UUID와 버전만 읽습니다. 이 테이블에 대한 `INSERT`, `UPDATE`, `DELETE`는 RPC에서만 실행합니다. |

- 서버에서 PIN과 관리자 비밀번호를 bcrypt로 검증합니다. 계정당 실패 5회면 15분 잠기며 관리자가 잠금을 해제할 수 있습니다. 4자리 PIN은 행사 전용이며 다른 서비스의 비밀번호를 재사용하지 마세요. 학번 소유 여부는 행사 현장에서 확인할 수 있습니다.
- 토큰은 열린 페이지의 메모리에만 유지합니다. 7분간 조작이 없으면 이 PC를 로그아웃하고, 새로고침 뒤에도 다시 로그인합니다. 접속자 수는 약 20초마다 갱신하며, 갑자기 종료된 탭은 마지막 요청 후 약 75초 뒤 접속 현황에서 사라집니다. 관리자 강제 로그아웃은 서버에서 즉시 세션을 차단합니다.
- 오목은 15×15 판에서 다섯 돌 이상을 이으면 승리합니다. 한 PC에서 2인 대전하거나, 4자리 방 코드를 공유하거나, 빠른 매칭으로 대기 중인 상대와 대전합니다. 서버가 차례, 보드 버전, 착수와 승패를 확인합니다. Realtime 알림과 3초 간격 상태 조회로 보드를 맞춥니다. [Supabase Realtime 문서](https://supabase.com/docs/guides/realtime/postgres-changes)
- 게임 기록은 브라우저가 계산해 전송합니다. 타자와 비행은 최고 점수, 로또는 1등까지 걸린 최소 횟수를 계정당 한 건 저장합니다. 행사 체험용 기록입니다.
- 타자는 글감별로 한 줄씩 연습합니다. 진주문산중학교·진주대곡중학교 교가, 성찰일지의 글·시 원문은 배포에 사용할 텍스트를 확보한 뒤 [typing-library.js](typing-library.js)의 해당 `lines`에 줄 단위로 추가합니다. 지금 바로 연습할 때는 글감을 선택해 **글감 붙여넣기**를 사용합니다. 붙여넣은 글은 해당 연습 창에만 유지합니다. 보왕삼매론과 대장부론은 고전 구절을 연습용 한국어로 풀어 쓴 문장을 제공합니다. [보왕삼매염불직지 원문](https://tripitaka.cbeta.org/mobile/index.php/index.php?index=T47n1974), [맹자 원문](https://dh.aks.ac.kr/Edu/wiki/index.php/%EB%A7%B9%EC%9E%90_%EC%9B%90%EB%AC%B8)
- 각 게임의 완료 조건은 게임 카드와 게임 창 상단에 표시합니다. 같은 로그인에서 서로 다른 게임 두 개를 완료하면 방명록이 열립니다. 게임 결과로 완료 여부를 계산하는 곳은 브라우저이며, Supabase는 게임별 중복과 방명록 제출 시 필요한 완료 수를 검증합니다. 로그아웃하면 이 로그인에서의 체험 진행도는 지워집니다. 관리자 화면에서는 이름과 등록 시각을 확인하고 기록을 삭제할 수 있습니다.
- 문산의 하루는 무작위 장면에서 여섯 번 선택해 지표 두 개를 60점 이상으로 마치면 이수합니다. AI 퀴즈는 40문제 중 매회 다섯 분야에서 두 개씩 뽑으며, 10문제 중 8개를 맞히면 이수합니다. 플래피 비행은 하트 3개로 시작하고 장애물에 닿지 않고 다섯 개를 지나면 이수합니다. 포커의 1,000패 연속 뽑기는 약 5초 동안 돌며, 개별 패를 기록하고 관측 분포를 실시간으로 갱신합니다.

## 현장 확인

1. 서로 다른 두 브라우저에서 학생 계정을 각각 가입한 뒤 접속자 수가 오르는지 확인합니다.
2. 타자 또는 비행 기록을 저장하고 다른 브라우저의 공유 랭킹을 엽니다.
3. 서로 다른 학생 계정으로 두 브라우저에서 오목의 **빠른 매칭**을 누릅니다. 번갈아 착수해 두 보드가 같이 바뀌는지 확인하고 4자리 방 코드로도 참가해 봅니다.
4. 한 학생으로 타자와 학교 축제 일기처럼 서로 다른 체험 두 개를 끝냅니다. 같은 게임을 다시 끝내도 완료 수가 늘지 않는지, 두 번째 게임 뒤 방명록이 열리고 제출하면 로그아웃되는지 확인합니다.
5. 관리자로 접속해 방명록 이름과 등록 시각을 확인하고, 강제 로그아웃을 확인합니다.
