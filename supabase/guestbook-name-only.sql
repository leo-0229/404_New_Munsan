begin;

-- 기존 방명록은 보존하고, 새 기록에서는 예전 입력 항목을 비워 둡니다.
alter table booth.guestbook
  alter column student_no drop not null,
  alter column message drop not null,
  alter column interested drop not null;

alter table booth.guestbook drop constraint if exists guestbook_name_only;
alter table booth.guestbook add constraint guestbook_name_only
  check (student_no is null and message is null and interested is null) not valid;

create table if not exists booth.experience_completions (
  session_key bytea not null references booth.sessions(token_hash) on delete cascade,
  game_id text not null,
  primary key (session_key, game_id)
);
alter table booth.experience_completions drop constraint if exists experience_completions_game_id_check;
insert into booth.experience_completions (session_key, game_id)
  select session_key, 'omok' from booth.experience_completions where game_id = 'reversi'
  on conflict do nothing;
delete from booth.experience_completions where game_id = 'reversi';
alter table booth.experience_completions add constraint experience_completions_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex'));
alter table booth.experience_completions enable row level security;

create or replace function public.booth_experience_complete(token text, game_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_status jsonb;
  session_hash bytea;
begin
  session_status := public.booth_api('ping', '{}'::jsonb, token);
  if session_status ? 'error' then
    return session_status;
  end if;
  if game_id is null or game_id not in ('typing','flight','chance','quiz','stats','omok','tetris','hex') then
    return jsonb_build_object('error', '알 수 없는 체험입니다.');
  end if;

  session_hash := extensions.digest(token, 'sha256');
  insert into booth.experience_completions (session_key, game_id)
    values (session_hash, game_id)
    on conflict do nothing;
  return '{}'::jsonb;
end;
$$;

create or replace function public.booth_guest_sign(token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  session_status jsonb;
  session_hash bytea;
  visitor booth.accounts;
begin
  -- 기존 세션 검증은 계정 행을 잠가 강제 로그아웃과의 순서를 보장합니다.
  session_status := public.booth_api('ping', '{}'::jsonb, token);
  if session_status ? 'error' then
    return session_status;
  end if;

  session_hash := extensions.digest(token, 'sha256');
  select a.* into visitor
  from booth.accounts a
  join booth.sessions s on s.account_id = a.id
  where s.token_hash = session_hash;

  if visitor.admin then
    return jsonb_build_object('error', '학생 계정으로 방명록을 남겨 주세요.');
  end if;

  if (select count(*) from booth.experience_completions e where e.session_key = session_hash) < 2 then
    return jsonb_build_object('error', '서로 다른 체험 두 개를 완료한 뒤 방명록을 남겨 주세요.');
  end if;

  insert into booth.guestbook (account_id, name)
    values (visitor.id, visitor.name);
  delete from booth.sessions where token_hash = session_hash;
  return '{}'::jsonb;
end;
$$;

revoke all on function public.booth_guest_sign(text) from public, anon, authenticated;
grant execute on function public.booth_guest_sign(text) to anon;
revoke all on function public.booth_experience_complete(text,text) from public, anon, authenticated;
grant execute on function public.booth_experience_complete(text,text) to anon;
notify pgrst, 'reload schema';

commit;
