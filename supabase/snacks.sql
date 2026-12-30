-- 간식 재고 + 이수 간식 + 직접 지급 기록(선생님·특별 간식·빼돌리기) + 랭킹(블록 드롭·비트 러시·틱택토 연승·로또 최다) + 새 체험(틱택토·10초 맞추기) + 헥스 9×9 + 온라인 틱택토 + 별점만 남기기 + 내 데이터 삭제 + 이수 조건(포트폴리오 포함 체험 4개)
-- schema.sql, guestbook-name-only.sql, omok.sql, rewards.sql, hex.sql, portfolio.sql을 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 여러 번 실행해도 안전합니다. 재고 수량은 처음 실행할 때만 넣습니다. omok.sql, rewards.sql, hex.sql, portfolio.sql 중 하나를 다시 실행했다면 이 파일도 다시 실행해 주세요.
begin;

-- 0) 체험과 게임 규칙
-- chance(문산의 하루)는 없어졌지만, 이미 완료한 학생의 기록이 남도록 목록에는 둡니다.
alter table booth.experience_completions drop constraint if exists experience_completions_game_id_check;
alter table booth.experience_completions add constraint experience_completions_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));
alter table booth.progress drop constraint if exists progress_game_id_check;
alter table booth.progress add constraint progress_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));

-- 10초 맞추기 기록(ten): 10초와의 차이를 1/1000초로 저장합니다. 로또처럼 작을수록 높은 순위이고, 0이면 정확히 10.000초입니다.
alter table booth.records drop constraint if exists records_game_check;
alter table booth.records add constraint records_game_check check (game in ('typing','flight','lotto','ten','lotto_max','tetris','binary','tictactoe'));
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_api(text,jsonb,text)'::regprocedure);
  changed text;
begin
  if position('''ten''' in definition) = 0 then
    changed := replace(definition,'or (game_name = ''lotto'' and points > 0 and accuracy_value is null)',
      'or (game_name = ''lotto'' and points > 0 and accuracy_value is null)
          or (game_name = ''ten'' and points between 0 and 60000 and accuracy_value is null)');
    changed := replace(changed,'(game_name = ''lotto'' and excluded.score < old.score)','(game_name in (''lotto'',''ten'') and excluded.score < old.score)');
    changed := replace(changed,'(game_name <> ''lotto'' and','(game_name not in (''lotto'',''ten'') and');
    changed := replace(changed,'when x.game = ''lotto'' then','when x.game in (''lotto'',''ten'') then');
    if (length(changed)-length(replace(changed,'''ten''',''))) / length('''ten''') <> 4 then
      raise exception '10초 맞추기 기록을 추가하지 못했습니다. booth_api가 예상과 다릅니다.';
    end if;
    execute changed;
  end if;
  -- 새 랭킹은 모두 클수록 높은 순위입니다. lotto_max: 로또 1등까지 가장 오래 걸린 횟수, tictactoe: AI 상대 연승
  definition := pg_get_functiondef('public.booth_api(text,jsonb,text)'::regprocedure);
  if position('''lotto_max''' in definition) = 0 then
    changed := replace(definition,'or (game_name = ''ten'' and points between 0 and 60000 and accuracy_value is null)',
      'or (game_name = ''ten'' and points between 0 and 60000 and accuracy_value is null)
          or (game_name = ''lotto_max'' and points > 0 and accuracy_value is null)
          or (game_name = ''tetris'' and points between 1 and 100000000 and accuracy_value is null)
          or (game_name = ''binary'' and points between 1 and 100 and accuracy_value is null)
          or (game_name = ''tictactoe'' and points between 1 and 1000 and accuracy_value is null)');
    if changed = definition then raise exception '새 랭킹을 추가하지 못했습니다. booth_api가 예상과 다릅니다.'; end if;
    execute changed;
  end if;
  definition := pg_get_functiondef('public.booth_rank(text,integer)'::regprocedure);
  if position('''ten''' in definition) = 0 then
    changed := replace(definition,'when r.game = ''lotto'' then','when r.game in (''lotto'',''ten'') then');
    if changed = definition then raise exception '10초 맞추기 랭킹을 추가하지 못했습니다. booth_rank가 예상과 다릅니다.'; end if;
    execute changed;
  end if;
end $patch$;

-- 포트폴리오: 별점만 있으면 되고 한 줄 피드백은 비워도 됩니다.
alter table booth.portfolio_feedback drop constraint if exists portfolio_feedback_comment_check;
alter table booth.portfolio_feedback add constraint portfolio_feedback_comment_check
  check (comment = '' or char_length(comment) between 2 and 100);
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_portfolio(text,jsonb,text)'::regprocedure);
  marker text := 'if char_length(note) not between 2 and 100 then';
begin
  if position(marker in definition) > 0 then
    execute replace(definition,marker,'if note <> '''' and char_length(note) not between 2 and 100 then');
  end if;
end $patch$;

-- 헥스 판을 11×11에서 9×9(81칸)로 줄입니다. 예전 크기의 방은 닫히고 새로 만들어야 합니다.
alter table booth.hex_rooms drop constraint if exists hex_rooms_board_check;
delete from booth.hex_rooms where cardinality(board) <> 81;
alter table booth.hex_rooms alter column board set default array_fill(0,array[81]);
alter table booth.hex_rooms add constraint hex_rooms_board_check check (cardinality(board) = 81);
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_hex(text,jsonb,text)'::regprocedure);
begin
  if position('array[121]' in definition) > 0 or position('between 1 and 121' in definition) > 0 then
    definition := replace(definition,'array[121]','array[81]');
    definition := replace(definition,'between 1 and 121','between 1 and 81');
    definition := replace(definition,'(square-1) / 11','(square-1) / 9');
    definition := replace(definition,'(square-1) % 11','(square-1) % 9');
    definition := replace(definition,'swap_col*11','swap_col*9');
    execute definition;
  end if;
end $patch$;
-- 한 변에서 반대 변까지 side의 돌이 이어졌는지 너비 우선 탐색으로 확인합니다.
create or replace function booth.hex_won(grid integer[], side integer)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  seen boolean[] := array_fill(false,array[81]);
  queue integer[] := '{}';
  head integer := 1;
  cell integer;
  r integer;
  c integer;
  nr integer;
  nc integer;
  i integer;
  k integer;
  dr integer[] := array[-1,-1,0,0,1,1];
  dc integer[] := array[0,1,-1,1,-1,0];
begin
  for i in 0..8 loop
    cell := case when side = 1 then i else i*9 end;
    if grid[cell+1] = side then
      seen[cell+1] := true;
      queue := queue || cell;
    end if;
  end loop;
  while head <= coalesce(array_length(queue,1),0) loop
    cell := queue[head];
    head := head + 1;
    r := cell / 9;
    c := cell % 9;
    if (side = 1 and r = 8) or (side = 2 and c = 8) then return true; end if;
    for k in 1..6 loop
      nr := r + dr[k];
      nc := c + dc[k];
      if nr between 0 and 8 and nc between 0 and 8
         and not seen[nr*9+nc+1] and grid[nr*9+nc+1] = side then
        seen[nr*9+nc+1] := true;
        queue := queue || (nr*9+nc);
      end if;
    end loop;
  end loop;
  return false;
end;
$$;

-- 온라인 틱택토 (3×3 = 9칸, 1 = ✕ 방장, 2 = ○ 참가자). 진행 방식은 오목·헥스와 같습니다.
create table if not exists booth.ttt_rooms (
  id uuid primary key references public.booth_room_events on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  mode text not null check (mode in ('quick','code')),
  host_key bytea not null references booth.sessions(token_hash) on delete cascade,
  guest_key bytea references booth.sessions(token_hash) on delete cascade,
  board integer[] not null default array_fill(0,array[9]) check (cardinality(board) = 9),
  turn integer not null default 1 check (turn between 0 and 2),
  winner integer not null default 0 check (winner between 0 and 2),
  last_move integer,
  revision integer not null default 0,
  closed boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists ttt_open_code on booth.ttt_rooms(code) where not closed;
create index if not exists ttt_queue on booth.ttt_rooms(created_at) where mode = 'quick' and not closed and guest_key is null;
create index if not exists ttt_host_key on booth.ttt_rooms(host_key);
create index if not exists ttt_guest_key on booth.ttt_rooms(guest_key);
alter table booth.ttt_rooms enable row level security;

create or replace function booth.ttt_won(grid integer[], side integer)
returns boolean language sql immutable set search_path = '' as $$
  select exists (select 1 from (values (1,2,3),(4,5,6),(7,8,9),(1,4,7),(2,5,8),(3,6,9),(1,5,9),(3,5,7)) l(a,b,c)
    where grid[l.a] = side and grid[l.b] = side and grid[l.c] = side);
$$;

create or replace function public.booth_ttt(action text,args jsonb,token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_status jsonb;
  session_hash bytea;
  actor_id uuid;
  room booth.ttt_rooms;
  new_code text;
  room_id uuid;
  player_side integer;
  square integer;
  next_board integer[];
  next_turn integer;
  won integer;
begin
  access_status := public.booth_api('ping', '{}'::jsonb, token);
  if access_status ? 'error' then return access_status; end if;
  session_hash := extensions.digest(token,'sha256');
  select s.account_id into actor_id from booth.sessions s where s.token_hash = session_hash;

  if action in ('quick','create') then
    perform pg_advisory_xact_lock(hashtext('booth-ttt-matching'));
    update booth.ttt_rooms r set closed = true
      where not r.closed and r.updated_at < now()-interval '30 minutes';
    delete from booth.ttt_rooms r where r.updated_at < now()-interval '2 hours';
    delete from public.booth_room_events e
      where not exists (select 1 from booth.ttt_rooms r where r.id = e.id)
        and not exists (select 1 from booth.omok_rooms o where o.id = e.id)
        and not exists (select 1 from booth.hex_rooms h where h.id = e.id)
        and not exists (select 1 from booth.rooms legacy where legacy.id = e.id);

    if action = 'quick' then
      select r.* into room from booth.ttt_rooms r
        where r.mode = 'quick' and not r.closed and r.turn > 0
          and session_hash in (r.host_key,r.guest_key)
        order by r.created_at desc limit 1 for update;
      if not found then
        select r.* into room from booth.ttt_rooms r
          join booth.sessions host on host.token_hash = r.host_key
          where r.mode = 'quick' and not r.closed and r.guest_key is null
            and host.account_id <> actor_id and host.seen_at > now()-interval '75 seconds'
            and host.expires_at > now()
          order by r.created_at limit 1 for update of r;
        if found then
          update booth.ttt_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
            where r.id = room.id returning * into room;
          update public.booth_room_events set revision = room.revision where id = room.id;
        end if;
      end if;
    end if;
    if room.id is null then
      select lpad(n::text,4,'0') into new_code from generate_series(0,9999) g(n)
        where not exists (select 1 from booth.ttt_rooms r where r.code = lpad(n::text,4,'0') and not r.closed)
        order by random() limit 1;
      if not found then return jsonb_build_object('error','지금 사용할 수 있는 방 코드가 없습니다.'); end if;
      insert into public.booth_room_events default values returning id into room_id;
      insert into booth.ttt_rooms (id,code,mode,host_key)
        values (room_id,new_code,case when action = 'quick' then 'quick' else 'code' end,session_hash)
        returning * into room;
    end if;
  elsif action = 'join' then
    select r.* into room from booth.ttt_rooms r
      join booth.sessions host on host.token_hash = r.host_key
      where r.code = args->>'code' and r.mode = 'code' and not r.closed
        and r.updated_at > now()-interval '30 minutes'
        and host.expires_at > now() and host.seen_at > now()-interval '75 seconds'
      for update of r;
    if not found then return jsonb_build_object('error','열려 있는 틱택토 방을 찾지 못했습니다.'); end if;
    if room.host_key is distinct from session_hash and room.guest_key is distinct from session_hash then
      if room.guest_key is not null then return jsonb_build_object('error','이미 두 명이 참가 중입니다.'); end if;
      if exists (select 1 from booth.sessions s where s.token_hash = room.host_key and s.account_id = actor_id) then
        return jsonb_build_object('error','다른 학생 계정으로 참가해 주세요.');
      end if;
      update booth.ttt_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  elsif action in ('get','move','leave') then
    select r.* into room from booth.ttt_rooms r
      where r.id = (args->>'id')::uuid and session_hash in (r.host_key,r.guest_key)
      for update;
    if not found or room.updated_at <= now()-interval '30 minutes' then
      return jsonb_build_object('error','방이 종료되었거나 상대의 세션이 끝났습니다.','unavailable',true);
    end if;
    if action = 'leave' and not room.closed then
      update booth.ttt_rooms r set closed = true,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    elsif action = 'move' then
      player_side := case when room.host_key = session_hash then 1 else 2 end;
      square := (args->>'position')::integer;
      if room.closed or room.guest_key is null or room.turn <> player_side
         or room.revision is distinct from (args->>'revision')::integer
         or square is null or square not between 1 and 9 or room.board[square] <> 0 then
        return jsonb_build_object('error','현재 그 자리에 둘 수 없습니다.');
      end if;
      next_board := room.board;
      next_board[square] := player_side;
      won := case when booth.ttt_won(next_board,player_side) then player_side else 0 end;
      next_turn := case when won <> 0 or array_position(next_board,0) is null then 0 else 3-player_side end;
      update booth.ttt_rooms r set board = next_board,turn = next_turn,winner = won,last_move = square,
        revision = r.revision+1,updated_at = now() where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  else
    return jsonb_build_object('error','지원하지 않는 틱택토 요청입니다.');
  end if;
  return jsonb_build_object('id',room.id,'code',room.code,'mode',room.mode,'board',room.board,
    'turn',room.turn,'winner',room.winner,'last',room.last_move,'revision',room.revision,
    'ready',room.guest_key is not null,'closed',room.closed,'side',case when room.host_key = session_hash then 1 else 2 end);
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','현재 대전 상태를 다시 확인해 주세요.');
end;
$$;

revoke all on function public.booth_ttt(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_ttt(text,jsonb,text) to anon;

-- 오목·헥스 정리 작업이 틱택토 방의 실시간 이벤트를 지우지 않도록 합니다.
do $patch$
declare
  target text;
  definition text;
  changed text;
begin
  foreach target in array array['public.booth_omok(text,jsonb,text)','public.booth_hex(text,jsonb,text)'] loop
    definition := pg_get_functiondef(target::regprocedure);
    if position('booth.ttt_rooms' in definition) = 0 then
      changed := regexp_replace(definition,'(delete from public\.booth_room_events e\s+where )',
        '\1not exists (select 1 from booth.ttt_rooms t where t.id = e.id) and ');
      if changed = definition then
        raise exception '%의 방 정리 문장을 찾지 못했습니다.',target;
      end if;
      execute changed;
    end if;
  end loop;
end $patch$;

-- 1) 학생이 받을 간식은 종류(마이쮸/초코바)로만 기록하고, 초코바의 종류는 도장 데스크에서 건넬 때 고릅니다.
--    reward_items.stock은 이제 쓰지 않습니다. 실제 재고는 아래 booth.snacks입니다.
alter table booth.reward_items drop constraint if exists reward_items_item_check;
insert into booth.reward_items (item, label, stock) values ('choco','초코바',0) on conflict do nothing;
update booth.rewards set item = 'choco' where item = 'twix';
delete from booth.reward_items where item = 'twix';

-- complete(이수), typing_goal(타자 목표 타수), *_best(부스 최고 기록). start, complete_choco는 예전 규칙으로 쌓인 기록을 위해 남겨 둡니다.
-- ten_perfect: 10초 맞추기에서 정확히 10.000초 → 페레로로쉐
insert into booth.reward_items (item, label, stock) values ('special','페레로로쉐',0) on conflict do nothing;
alter table booth.rewards drop constraint if exists rewards_kind_check;
alter table booth.rewards add constraint rewards_kind_check
  check (kind in ('start','complete','complete_choco','typing_goal','typing_best','flight_best','ten_perfect'));

-- 2) 실제 재고. special(페레로로쉐)은 10.000초를 맞힌 학생과 직접 지급(최종 1등 등)으로만 나갑니다.
create table if not exists booth.snacks (
  item text primary key,
  grp text not null check (grp in ('maichew','choco','special')),
  label text not null,
  stock integer not null check (stock between 0 and 100000),
  place integer not null
);
-- 데스크에서 나간 수를 직접 고치면, 지급 기록의 합계와 다른 만큼을 adjust에 둡니다. (나간 수 = 기록 합계 + adjust)
alter table booth.snacks add column if not exists adjust integer not null default 0;
alter table booth.snacks enable row level security;
-- 마이쮸는 맛을 나누지 않고 한 가지로 셉니다. 처음이면 535개(포도 140·복숭아 110·사과 155·딸기 130)이고,
-- 맛별로 세던 재고가 있으면 그 합계를 이어받습니다. (나간 기록은 아래에서 옮깁니다.)
insert into booth.snacks (item, grp, label, stock, place)
  select 'maichew','maichew','마이쮸',coalesce(sum(s.stock),535)::integer,1 from booth.snacks s where s.grp = 'maichew' having count(*) filter (where s.item = 'maichew') = 0
  on conflict do nothing;
insert into booth.snacks (item, grp, label, stock, place) values
  ('twix','choco','트윅스',130,5),
  ('kitkat','choco','킷캣',50,6),
  ('ferrero','special','페레로로쉐(3구)',48,7)
  on conflict do nothing;

-- 나간 간식 장부. 계정을 지워도 재고가 되살아나지 않도록 기록은 남깁니다.
create table if not exists booth.handouts (
  id uuid primary key default gen_random_uuid(),
  item text not null references booth.snacks,
  quantity integer not null check (quantity between 1 and 100),
  source text not null check (source in ('reward','teacher','special','etc','skim')),
  account_id uuid references booth.accounts on delete set null,
  recipient text not null check (char_length(recipient) between 1 and 80),
  note text not null default '' check (char_length(note) <= 100),
  created_at timestamptz not null default now()
);
alter table booth.handouts drop constraint if exists handouts_source_check;
alter table booth.handouts add constraint handouts_source_check check (source in ('reward','teacher','special','etc','skim'));
-- 맛별로 나간 기록을 마이쮸 하나로 합칩니다. 개수와 받은 사람은 그대로 남습니다.
update booth.handouts h set item = 'maichew' from booth.snacks s where s.item = h.item and s.grp = 'maichew' and s.item <> 'maichew';
delete from booth.snacks where grp = 'maichew' and item <> 'maichew';
create index if not exists handouts_item on booth.handouts (item);
create index if not exists handouts_account on booth.handouts (account_id);
alter table booth.handouts enable row level security;

create or replace function booth.snack_left(snack text)
returns integer language sql stable security definer set search_path = '' as $$
  select s.stock - s.adjust - coalesce((select sum(h.quantity) from booth.handouts h where h.item = s.item),0)::integer
  from booth.snacks s where s.item = snack;
$$;
-- 종류별로 남은 재고에서, 이미 받기로 한 학생 몫을 뺀 수
create or replace function booth.group_free(kind_of text)
returns integer language sql stable security definer set search_path = '' as $$
  select (coalesce((select sum(booth.snack_left(s.item)) from booth.snacks s where s.grp = kind_of),0)
    - coalesce((select sum(r.quantity) from booth.rewards r where r.item = kind_of and r.handed_at is null),0))::integer;
$$;
revoke all on function booth.snack_left(text) from public, anon, authenticated;
revoke all on function booth.group_free(text) from public, anon, authenticated;

-- 내 데이터 삭제 뒤 다시 가입해 같은 간식을 또 받지 못하게, 이미 받은 간식의 종류만 남깁니다.
-- 이름과 학번 대신 이 DB에만 있는 임의의 키로 바꾼 값을 저장합니다. 행사가 끝나면 두 표를 비워도 됩니다.
create table if not exists booth.erase_key (one boolean primary key default true check (one), secret bytea not null);
insert into booth.erase_key (secret) values (extensions.gen_random_bytes(32)) on conflict do nothing;
create table if not exists booth.claimed (
  person bytea not null,
  kind text not null,
  primary key (person, kind)
);
alter table booth.erase_key enable row level security;
alter table booth.claimed enable row level security;
create or replace function booth.person_mark(student text)
returns bytea language sql stable security definer set search_path = '' as $$
  select extensions.hmac(convert_to(student,'UTF8'),k.secret,'sha256') from booth.erase_key k;
$$;
revoke all on function booth.person_mark(text) from public, anon, authenticated;

-- 3) 받을 간식 기록. 같은 이유로는 계정당 한 번이며, 재고가 모자라면 남은 만큼만 줍니다.
drop function if exists booth.grant_reward(uuid,text,text);
create or replace function booth.grant_reward(person uuid, reward_kind text, reward_item text, amount integer default 1)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  given integer;
begin
  if exists (select 1 from booth.rewards where account_id = person and kind = reward_kind) then return false; end if;
  if exists (select 1 from booth.claimed c join booth.accounts a on c.person = booth.person_mark(a.student_no)
    where a.id = grant_reward.person and c.kind = reward_kind) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  given := least(amount, booth.group_free(reward_item));
  if given < 1 then return false; end if;
  insert into booth.rewards (account_id, kind, item, quantity) values (person, reward_kind, reward_item, given)
    on conflict (account_id, kind) do nothing;
  return found;
end $$;
revoke all on function booth.grant_reward(uuid,text,text,integer) from public, anon, authenticated;

-- 이수 조건: 문정동 포트폴리오를 포함해 서로 다른 체험 4개 이상. (portfolio.sql의 함수를 대신합니다. passport.js의 REQUIRED, MANDATORY와 맞춰 주세요.)
create or replace function booth.is_complete(person uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select count(*) >= 4
     and count(*) filter (where p.game_id = 'portfolio') = 1
  from booth.progress p where p.account_id = person;
$$;
revoke all on function booth.is_complete(uuid) from public, anon, authenticated;

create or replace function public.booth_guest_sign(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if visitor.admin then return jsonb_build_object('error','학생 계정으로 방명록을 남겨 주세요.'); end if;
  if not booth.is_complete(visitor.id) then
    return jsonb_build_object('error','문정동 포트폴리오를 포함해 체험 네 개를 완료한 뒤 방명록을 남겨 주세요.');
  end if;
  insert into booth.guestbook (account_id, name) values (visitor.id, visitor.name);
  delete from booth.sessions where token_hash = extensions.digest(token,'sha256');
  return '{}'::jsonb;
end $$;

-- 이수하면 한 사람에 마이쮸 2개(하나만 남았으면 1개). 마이쮸가 다 나가면 초코바 1개로 줍니다.
-- 예전 규칙(체험 3개·이수 간식)으로 이미 받은 사람에게는 또 주지 않습니다. 이번에 새로 생긴 것만 돌려줍니다.
create or replace function booth.settle_rewards(person uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  fresh text[] := '{}';
begin
  if booth.is_complete(person) and not exists (select 1 from booth.rewards r
       where r.account_id = person and r.kind in ('start','complete','complete_choco'))
     and (booth.grant_reward(person,'complete','maichew',2) or booth.grant_reward(person,'complete','choco',1)) then
    fresh := fresh || 'complete'::text;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'item',r.item,'label',i.label,'quantity',r.quantity) order by r.kind)
    from booth.rewards r join booth.reward_items i on i.item = r.item
    where r.account_id = person and r.kind = any(fresh)),'[]'::jsonb);
end $$;
revoke all on function booth.settle_rewards(uuid) from public, anon, authenticated;

create or replace function public.booth_experience_complete(token text, game_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  done integer;
  fresh jsonb;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if game_id is null or game_id not in ('typing','flight','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten') then
    return jsonb_build_object('error','알 수 없는 체험입니다.');
  end if;
  insert into booth.experience_completions (session_key, game_id)
    values (extensions.digest(token,'sha256'), game_id) on conflict do nothing;
  if visitor.admin then return jsonb_build_object('games',0); end if;
  insert into booth.progress (account_id, game_id) values (visitor.id, game_id) on conflict do nothing;
  select count(*) into done from booth.progress p where p.account_id = visitor.id;
  fresh := booth.settle_rewards(visitor.id);
  return jsonb_build_object('games',done,'granted',jsonb_array_length(fresh) > 0,'fresh',fresh,
    'rewards',booth.rewards_of(visitor.id));
end $$;

create or replace function public.booth_me(token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if not visitor.admin then perform booth.settle_rewards(visitor.id); end if;
  return jsonb_build_object(
    'games',coalesce((select jsonb_agg(p.game_id order by p.completed_at) from booth.progress p where p.account_id = visitor.id),'[]'::jsonb),
    'rewards',booth.rewards_of(visitor.id),
    'avatar',visitor.avatar,'revisit',visitor.revisit,'created_at',visitor.created_at);
end $$;

-- 기록 간식(초코바). 이수 간식과 별개이고, 같은 이유로는 계정당 한 번입니다. (rewards.sql의 함수를 대신합니다.)
--   typing_goal: 타자 goal_speed타 이상 → 1개 / typing_best, flight_best: 부스 최고 기록 경신 → best_amount개
--   ten_perfect: 10초 맞추기 정확히 10.000초(차이 0) → 페레로로쉐 1개. 10초 맞추기의 최고 기록에는 초코바가 없습니다.
-- improved는 이번 점수가 내 최고 기록이 되었는지(처음 기록 포함)를 알려 줍니다.
-- 기록이 없는 초반에 낮은 점수로 받아 가지 않도록, 최고 기록도 타자 goal_speed타·비행 flight_floor개는 넘어야 합니다.
-- goal_speed를 바꾸면 typing.js의 TYPING_TREAT도, best_amount를 바꾸면 rank.html과 README의 안내도 같이 바꿔 주세요.
create or replace function public.booth_record(token text, game text, score integer, accuracy integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  goal_speed constant integer := 300;
  flight_floor constant integer := 10;
  best_amount constant integer := 3;
  visitor booth.accounts;
  previous integer;
  mine integer;
  lower_wins constant boolean := coalesce(game in ('lotto','ten'),false);
  saved jsonb;
  best boolean;
  worthy boolean;
  spot bigint;
  fresh text[] := '{}';
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  perform pg_advisory_xact_lock(hashtext('booth-best:' || coalesce(game,'')));
  select case when lower_wins then min(r.score) else max(r.score) end into previous
    from booth.records r join booth.accounts a on a.id = r.account_id
    where r.game = booth_record.game and not a.disabled and not a.admin;
  select r.score into mine from booth.records r where r.game = booth_record.game and r.account_id = visitor.id;
  saved := public.booth_api('record',jsonb_build_object('game',game,'score',score,'accuracy',accuracy),token);
  if saved ? 'error' then return saved; end if;
  best := not visitor.admin and (
    (game in ('typing','flight','tetris','binary','tictactoe') and score > coalesce(previous,0) and (game <> 'typing' or coalesce(accuracy,0) >= 85))
    or (game = 'ten' and (previous is null or score < previous)));
  worthy := not visitor.admin and ((game = 'typing' and score >= goal_speed and coalesce(accuracy,0) >= 85)
    or (game = 'flight' and score >= flight_floor));
  if worthy and game = 'typing' and booth.grant_reward(visitor.id,'typing_goal','choco',1) then
    fresh := fresh || 'typing_goal'::text;
  end if;
  if worthy and best and booth.grant_reward(visitor.id,game || '_best','choco',best_amount) then
    fresh := fresh || (game || '_best');
  end if;
  if not visitor.admin and game = 'ten' and score = 0 and booth.grant_reward(visitor.id,'ten_perfect','special',1) then
    fresh := fresh || 'ten_perfect'::text;
  end if;
  -- place: 이번 점수가 아니라 내 최고 기록의 순위
  select x.place into spot from (select r.account_id, row_number() over (order by
      case when lower_wins then r.score else -r.score end, r.accuracy desc nulls last, r.created_at, r.id) as place
    from booth.records r join booth.accounts a on a.id = r.account_id
    where r.game = booth_record.game and not a.disabled and not a.admin) x where x.account_id = visitor.id;
  return jsonb_build_object('place',spot,'best',best,'improved',mine is null or (case when lower_wins then score < mine else score > mine end),
    'granted',cardinality(fresh) > 0,'previous',previous,
    'fresh',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'item',r.item,'label',i.label,'quantity',r.quantity) order by r.kind)
      from booth.rewards r join booth.reward_items i on i.item = r.item
      where r.account_id = visitor.id and r.kind = any(fresh)),'[]'::jsonb));
end $$;
revoke all on function public.booth_record(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.booth_record(text,text,integer,integer) to anon;

-- 4) 도장 데스크: 건네기, 직접 지급, 빼돌리기, 수량 고치기
create or replace function public.booth_desk(token text, action text, args jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  target booth.accounts;
  snack booth.snacks;
  owed record;
  pick record;
  need integer;
  chosen integer;
  amount integer;
  stamp timestamptz;
  who text;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if not visitor.admin then return jsonb_build_object('error','관리자 계정으로 로그인해 주세요.'); end if;
  if action in ('hand','unhand','give','unskim','cancel','count','total','gone') then
    perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  end if;

  if action = 'hand' then
    -- args: {id, picks:{maichew:1, twix:1}}
    select a.* into target from booth.accounts a where a.id = (args->>'id')::uuid;
    if not exists (select 1 from booth.rewards r where r.account_id = target.id and r.handed_at is null) then
      return jsonb_build_object('error','이미 건넸거나 받을 간식이 없어요.');
    end if;
    if exists (select 1 from jsonb_each_text(coalesce(args->'picks','{}'::jsonb)) p
        left join booth.snacks s on s.item = p.key
        where s.item is null or p.value::integer < 1) then
      return jsonb_build_object('error','고른 간식을 다시 확인해 주세요.');
    end if;
    for owed in select g.grp, i.label,
        coalesce((select sum(r.quantity) from booth.rewards r
          where r.account_id = target.id and r.item = g.grp and r.handed_at is null),0)::integer as quantity
      from (values ('maichew'),('choco'),('special')) g(grp) join booth.reward_items i on i.item = g.grp loop
      select least(owed.quantity, greatest(0,sum(booth.snack_left(s.item))))::integer into need
        from booth.snacks s where s.grp = owed.grp;
      select coalesce(sum(p.value::integer),0)::integer into chosen
        from jsonb_each_text(coalesce(args->'picks','{}'::jsonb)) p join booth.snacks s on s.item = p.key where s.grp = owed.grp;
      if chosen <> need then
        return jsonb_build_object('error',format('%s %s개를 골라 주세요.',owed.label,need));
      end if;
    end loop;
    for pick in select s.item, s.label, p.value::integer as quantity
      from jsonb_each_text(coalesce(args->'picks','{}'::jsonb)) p join booth.snacks s on s.item = p.key loop
      if booth.snack_left(pick.item) < pick.quantity then
        -- 앞서 넣은 줄까지 되돌리도록 예외로 끝냅니다.
        raise exception using errcode = 'P0404', message = format('%s 재고가 모자라요. 다른 간식을 골라 주세요.',pick.label);
      end if;
      insert into booth.handouts (item, quantity, source, account_id, recipient)
        values (pick.item, pick.quantity, 'reward', target.id, target.student_no || ' ' || target.name);
    end loop;
    -- handouts.created_at과 handed_at은 같은 트랜잭션의 now()라 되돌리기에서 짝을 맞출 수 있습니다.
    update booth.rewards set handed_at = now() where account_id = target.id and handed_at is null;
    return '{}'::jsonb;
  elsif action = 'unhand' then
    select max(r.handed_at) into stamp from booth.rewards r where r.account_id = (args->>'id')::uuid;
    delete from booth.handouts h where h.account_id = (args->>'id')::uuid and h.source = 'reward' and h.created_at = stamp;
    update booth.rewards set handed_at = null where account_id = (args->>'id')::uuid and handed_at = stamp;
    return '{}'::jsonb;
  elsif action = 'give' then
    -- args: {item, quantity, source, recipient, note}
    select s.* into snack from booth.snacks s where s.item = args->>'item';
    amount := (args->>'quantity')::integer;
    who := btrim(regexp_replace(coalesce(args->>'recipient',''),'\s+',' ','g'));
    if snack.item is null then return jsonb_build_object('error','간식을 골라 주세요.'); end if;
    if amount is null or amount not between 1 and 100 then return jsonb_build_object('error','개수를 1~100으로 입력해 주세요.'); end if;
    if char_length(who) not between 1 and 40 then return jsonb_build_object('error','누구에게 줬는지 40자 안으로 적어 주세요.'); end if;
    if coalesce(args->>'source','') not in ('teacher','special','etc','skim') then return jsonb_build_object('error','받는 사람 구분을 골라 주세요.'); end if;
    if booth.snack_left(snack.item) < amount then
      return jsonb_build_object('error',format('%s은(는) %s개 남았어요.',snack.label,booth.snack_left(snack.item)));
    end if;
    if booth.group_free(snack.grp) < amount then
      return jsonb_build_object('error',format('줄 선 학생 몫을 빼면 %s개까지 줄 수 있어요.',greatest(0,booth.group_free(snack.grp))));
    end if;
    insert into booth.handouts (item, quantity, source, recipient, note)
      values (snack.item, amount, args->>'source', who, btrim(coalesce(args->>'note','')));
    return '{}'::jsonb;
  elsif action = 'unskim' then
    -- 빼돌리기는 한 번에 하나씩 적으므로 가장 최근 한 줄만 지웁니다.
    delete from booth.handouts h where h.id = (select x.id from booth.handouts x
      where x.source = 'skim' and x.item = args->>'item' order by x.created_at desc, x.id limit 1);
    return '{}'::jsonb;
  elsif action = 'cancel' then
    delete from booth.handouts h where h.id = (args->>'id')::uuid and h.source <> 'reward';
    if not found then return jsonb_build_object('error','학생에게 준 이수 간식은 과자 지급 탭에서 되돌려 주세요.'); end if;
    return '{}'::jsonb;
  elsif action = 'count' then
    -- 실제로 센 남은 개수에 맞춥니다.
    if (args->>'left')::integer is null or (args->>'left')::integer < 0 then
      return jsonb_build_object('error','0 이상의 정수로 입력해 주세요.');
    end if;
    update booth.snacks s set stock = (args->>'left')::integer + s.stock - booth.snack_left(s.item) where s.item = args->>'item';
    return '{}'::jsonb;
  elsif action in ('total','gone') then
    -- 전체 수(total)나 나간 수(gone)를 고칩니다. 나머지 하나는 그대로 두고 남은 수가 따라 바뀝니다.
    -- args: {item, value}
    select s.* into snack from booth.snacks s where s.item = args->>'item';
    amount := (args->>'value')::integer;
    if snack.item is null then return jsonb_build_object('error','간식을 골라 주세요.'); end if;
    if amount is null or amount not between 0 and 100000 then return jsonb_build_object('error','0~100000 사이의 정수로 입력해 주세요.'); end if;
    need := snack.stock - booth.snack_left(snack.item);  -- 지금 나간 수
    if action = 'total' then
      if amount < need then return jsonb_build_object('error',format('이미 %s개 나갔어요. 전체 수는 그보다 적을 수 없어요.',need)); end if;
      update booth.snacks s set stock = amount where s.item = snack.item;
    else
      if amount > snack.stock then return jsonb_build_object('error',format('전체 %s개보다 많을 수 없어요. 전체 수를 먼저 고쳐 주세요.',snack.stock)); end if;
      update booth.snacks s set adjust = s.adjust + amount - need where s.item = snack.item;
    end if;
    return '{}'::jsonb;
  elsif action = 'handouts' then
    return coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select h.id,h.item,s.label,h.quantity,h.source,h.recipient,h.note,h.created_at
      from booth.handouts h join booth.snacks s on s.item = h.item) x),'[]'::jsonb);
  elsif action = 'guests' then
    -- 방명록 트리(tree.html)용: 이름과 여권 동물만, 여러 번 남긴 학생은 한 번만 보냅니다.
    return coalesce((select jsonb_agg(jsonb_build_object('id',g.id,'name',g.name,'avatar',a.avatar) order by g.created_at, g.id)
      from (select distinct on (coalesce(b.account_id,b.id)) b.* from booth.guestbook b
        order by coalesce(b.account_id,b.id), b.created_at, b.id) g
      left join booth.accounts a on a.id = g.account_id),'[]'::jsonb);
  elsif action = 'users' then
    return coalesce((select jsonb_agg(x order by x.student_no) from (
      select a.id,a.student_no,a.name,a.avatar,a.disabled,a.revisit,a.created_at,
        a.locked_until > now() as locked,
        exists (select 1 from booth.sessions s where s.account_id = a.id and s.expires_at > now()
          and s.seen_at > now() - interval '75 seconds') as online,
        (select count(*) from booth.progress p where p.account_id = a.id) as games,
        booth.rewards_of(a.id) as rewards
      from booth.accounts a where not a.admin) x),'[]'::jsonb);
  elsif action = 'records' then
    return coalesce((select jsonb_agg(x order by x.game, x.place) from (
      select r.id,r.game,r.score,r.accuracy,r.created_at,a.id as account_id,a.student_no,a.name,a.avatar,a.disabled,
        row_number() over (partition by r.game order by
          case when r.game in ('lotto','ten') then r.score else -r.score end, r.accuracy desc nulls last, r.created_at, r.id) as place
      from booth.records r join booth.accounts a on a.id = r.account_id where not a.admin) x),'[]'::jsonb);
  elsif action <> 'summary' then
    return jsonb_build_object('error','지원하지 않는 요청입니다.');
  end if;

  return jsonb_build_object(
    'online',(select count(distinct s.account_id) from booth.sessions s join booth.accounts a on a.id = s.account_id
      where not a.disabled and not a.admin and s.expires_at > now() and s.seen_at > now() - interval '75 seconds'),
    'accounts',(select count(*) from booth.accounts where not admin),
    'completed',(select count(*) from booth.accounts a where not a.admin and booth.is_complete(a.id)),
    'playing',(select count(*) from (select p.account_id from booth.progress p
      group by p.account_id having not booth.is_complete(p.account_id)) x),
    'snacks',(select jsonb_agg(jsonb_build_object('item',s.item,'grp',s.grp,'label',s.label,'stock',s.stock,
        'left',booth.snack_left(s.item),
        'skimmed',coalesce((select sum(h.quantity) from booth.handouts h where h.item = s.item and h.source = 'skim'),0)) order by s.place) from booth.snacks s),
    'groups',(select jsonb_agg(jsonb_build_object('grp',i.item,'label',i.label,'free',booth.group_free(i.item),
        'owed',coalesce((select sum(r.quantity) from booth.rewards r where r.item = i.item and r.handed_at is null),0))
        order by array_position(array['maichew','choco','special'],i.item)) from booth.reward_items i where i.item in ('maichew','choco','special')),
    'people',coalesce((select jsonb_agg(x order by x.pending desc, x.latest desc) from (
      select a.id,a.student_no,a.name,a.avatar,
        (select count(*) from booth.progress p where p.account_id = a.id) as games,
        bool_or(r.handed_at is null) as pending,
        max(r.created_at) as latest,
        booth.rewards_of(a.id) as rewards,
        coalesce((select jsonb_agg(jsonb_build_object('label',s.label,'quantity',h.quantity) order by h.created_at, s.place)
          from booth.handouts h join booth.snacks s on s.item = h.item
          where h.account_id = a.id and h.source = 'reward'),'[]'::jsonb) as given
      from booth.rewards r join booth.accounts a on a.id = r.account_id
      group by a.id) x),'[]'::jsonb));
exception
  when sqlstate 'P0404' then return jsonb_build_object('error',sqlerrm);
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','입력값을 확인하고 다시 시도하세요.');
end $$;

-- 5) 내 데이터 삭제: 학생이 PIN을 다시 넣고 자기 계정과 기록을 모두 지웁니다. 되돌릴 수 없습니다.
-- 나간 간식 장부는 재고가 맞도록 개수만 남기고 이름과 학번을 지웁니다.
create or replace function public.booth_erase(token text, pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  mark text;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  if visitor.admin then return jsonb_build_object('error','관리자 계정은 지울 수 없어요.'); end if;
  if visitor.locked_until > now() then
    return jsonb_build_object('error','시도 횟수를 초과했습니다. 15분 후 다시 시도하세요.');
  end if;
  if extensions.crypt(coalesce(pin,''),visitor.password_hash) <> visitor.password_hash then
    update booth.accounts set failures = case when visitor.locked_until is null then visitor.failures + 1 else 1 end,
      locked_until = case when visitor.locked_until is null and visitor.failures >= 4 then now() + interval '15 minutes' end
      where id = visitor.id;
    return jsonb_build_object('error','PIN이 맞지 않아요.');
  end if;
  perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  insert into booth.claimed (person, kind)
    select booth.person_mark(visitor.student_no), case when r.kind in ('start','complete_choco') then 'complete' else r.kind end
    from booth.rewards r where r.account_id = visitor.id and r.handed_at is not null
    on conflict do nothing;
  mark := '(^|[^0-9])' || visitor.student_no || '([^0-9]|$)'; -- 직접 지급에 부원이 학번을 적어 둔 줄도 찾습니다.
  update booth.handouts h set recipient = '지운 여권', note = ''
    where h.account_id = visitor.id or h.recipient ~ mark or h.note ~ mark;
  delete from public.booth_room_events e where e.id in (
    select r.id from booth.rooms r where visitor.id in (r.player1,r.player2));
  delete from booth.guestbook g where g.account_id = visitor.id;
  delete from booth.accounts a where a.id = visitor.id; -- 세션, 기록, 도장, 받을 간식, 별점, 대전 방은 함께 지워집니다.
  return '{}'::jsonb;
end $$;
revoke all on function public.booth_erase(text,text) from public, anon, authenticated;
grant execute on function public.booth_erase(text,text) to anon;

revoke all on function public.booth_experience_complete(text,text) from public, anon, authenticated;
grant execute on function public.booth_experience_complete(text,text) to anon;
revoke all on function public.booth_me(text) from public, anon, authenticated;
grant execute on function public.booth_me(text) to anon;
revoke all on function public.booth_desk(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.booth_desk(text,text,jsonb) to anon;
notify pgrst, 'reload schema';
commit;
