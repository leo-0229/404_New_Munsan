-- 온라인 헥스 + 새 체험(블록 드롭 'tetris', 헥스 'hex') 등록
-- schema.sql, guestbook-name-only.sql, omok.sql, rewards.sql을 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 여러 번 실행해도 안전합니다. (스왑 규칙이 추가되었으니 이미 실행했어도 한 번 더 실행해 주세요.) omok.sql을 다시 실행했다면 이 파일도, 이 파일을 다시 실행했다면 portfolio.sql과 snacks.sql도 다시 실행해 주세요.
begin;

-- 1) 체험 목록에 tetris, hex 추가
alter table booth.experience_completions drop constraint if exists experience_completions_game_id_check;
alter table booth.experience_completions add constraint experience_completions_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));
alter table booth.progress drop constraint if exists progress_game_id_check;
alter table booth.progress add constraint progress_game_id_check
  check (game_id in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary','tictactoe','ten'));

do $patch$
declare
  definition text := pg_get_functiondef('public.booth_experience_complete(text,text)'::regprocedure);
begin
  if position('''tetris''' in definition) = 0 then
    execute replace(definition,'''stats'',''omok'')','''stats'',''omok'',''tetris'',''hex'')');
  end if;
end $patch$;

-- 2) 헥스 방 (9×9 = 81칸, 1 = 빨강 위↔아래, 2 = 파랑 왼쪽↔오른쪽)
create table if not exists booth.hex_rooms (
  id uuid primary key references public.booth_room_events on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  mode text not null check (mode in ('quick','code')),
  host_key bytea not null references booth.sessions(token_hash) on delete cascade,
  guest_key bytea references booth.sessions(token_hash) on delete cascade,
  board integer[] not null default array_fill(0,array[81]) check (cardinality(board) = 81),
  turn integer not null default 1 check (turn between 0 and 2),
  winner integer not null default 0 check (winner between 0 and 2),
  last_move integer,
  revision integer not null default 0,
  closed boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists hex_open_code on booth.hex_rooms(code) where not closed;
create index if not exists hex_queue on booth.hex_rooms(created_at) where mode = 'quick' and not closed and guest_key is null;
create index if not exists hex_host_key on booth.hex_rooms(host_key);
create index if not exists hex_guest_key on booth.hex_rooms(guest_key);
alter table booth.hex_rooms enable row level security;

-- 오목 정리 작업이 헥스 방의 실시간 이벤트를 지우지 않도록 합니다.
do $patch$
declare
  definition text := pg_get_functiondef('public.booth_omok(text,jsonb,text)'::regprocedure);
  marker text := 'and not exists (select 1 from booth.rooms legacy where legacy.id = e.id);';
begin
  if position('booth.hex_rooms' in definition) = 0 and position(marker in definition) > 0 then
    execute replace(definition,marker,
      'and not exists (select 1 from booth.rooms legacy where legacy.id = e.id)
        and not exists (select 1 from booth.hex_rooms hx where hx.id = e.id);');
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

create or replace function public.booth_hex(action text,args jsonb,token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_status jsonb;
  session_hash bytea;
  actor_id uuid;
  room booth.hex_rooms;
  new_code text;
  room_id uuid;
  player_side integer;
  square integer;
  next_board integer[];
  next_turn integer;
  won integer;
  swap_row integer;
  swap_col integer;
begin
  access_status := public.booth_api('ping', '{}'::jsonb, token);
  if access_status ? 'error' then return access_status; end if;
  session_hash := extensions.digest(token,'sha256');
  select s.account_id into actor_id from booth.sessions s where s.token_hash = session_hash;

  if action in ('quick','create') then
    perform pg_advisory_xact_lock(hashtext('booth-hex-matching'));
    update booth.hex_rooms r set closed = true
      where not r.closed and r.updated_at < now()-interval '30 minutes';
    delete from booth.hex_rooms r where r.updated_at < now()-interval '2 hours';
    delete from public.booth_room_events e
      where not exists (select 1 from booth.hex_rooms r where r.id = e.id)
        and not exists (select 1 from booth.omok_rooms o where o.id = e.id)
        and not exists (select 1 from booth.rooms legacy where legacy.id = e.id);

    if action = 'quick' then
      select r.* into room from booth.hex_rooms r
        where r.mode = 'quick' and not r.closed and r.turn > 0
          and session_hash in (r.host_key,r.guest_key)
        order by r.created_at desc limit 1 for update;
      if not found then
        select r.* into room from booth.hex_rooms r
          join booth.sessions host on host.token_hash = r.host_key
          where r.mode = 'quick' and not r.closed and r.guest_key is null
            and host.account_id <> actor_id and host.seen_at > now()-interval '75 seconds'
            and host.expires_at > now()
          order by r.created_at limit 1 for update of r;
        if found then
          update booth.hex_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
            where r.id = room.id returning * into room;
          update public.booth_room_events set revision = room.revision where id = room.id;
        end if;
      end if;
    end if;
    if room.id is null then
      select lpad(n::text,4,'0') into new_code from generate_series(0,9999) g(n)
        where not exists (select 1 from booth.hex_rooms r where r.code = lpad(n::text,4,'0') and not r.closed)
        order by random() limit 1;
      if not found then return jsonb_build_object('error','지금 사용할 수 있는 방 코드가 없습니다.'); end if;
      insert into public.booth_room_events default values returning id into room_id;
      insert into booth.hex_rooms (id,code,mode,host_key)
        values (room_id,new_code,case when action = 'quick' then 'quick' else 'code' end,session_hash)
        returning * into room;
    end if;
  elsif action = 'join' then
    select r.* into room from booth.hex_rooms r
      join booth.sessions host on host.token_hash = r.host_key
      where r.code = args->>'code' and r.mode = 'code' and not r.closed
        and r.updated_at > now()-interval '30 minutes'
        and host.expires_at > now() and host.seen_at > now()-interval '75 seconds'
      for update of r;
    if not found then return jsonb_build_object('error','열려 있는 헥스 방을 찾지 못했습니다.'); end if;
    if room.host_key is distinct from session_hash and room.guest_key is distinct from session_hash then
      if room.guest_key is not null then return jsonb_build_object('error','이미 두 명이 참가 중입니다.'); end if;
      if exists (select 1 from booth.sessions s where s.token_hash = room.host_key and s.account_id = actor_id) then
        return jsonb_build_object('error','다른 학생 계정으로 참가해 주세요.');
      end if;
      update booth.hex_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  elsif action in ('get','move','swap','leave') then
    select r.* into room from booth.hex_rooms r
      where r.id = (args->>'id')::uuid and session_hash in (r.host_key,r.guest_key)
      for update;
    if not found or room.updated_at <= now()-interval '30 minutes' then
      return jsonb_build_object('error','방이 종료되었거나 상대의 세션이 끝났습니다.','unavailable',true);
    end if;
    if action = 'leave' and not room.closed then
      update booth.hex_rooms r set closed = true,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    elsif action = 'swap' then
      -- 스왑 규칙: 빨강 첫 돌 하나만 있고 파랑 차례일 때, 그 돌을 대각선 대칭 자리의 파랑 돌로 바꿉니다.
      player_side := case when room.host_key = session_hash then 1 else 2 end;
      square := array_position(room.board,1);
      if room.closed or room.guest_key is null or player_side <> 2 or room.turn <> 2
         or room.revision is distinct from (args->>'revision')::integer
         or square is null or (select count(*) from unnest(room.board) v where v <> 0) <> 1 then
        return jsonb_build_object('error','지금은 스왑할 수 없습니다.');
      end if;
      swap_row := (square-1) / 9;
      swap_col := (square-1) % 9;
      next_board := array_fill(0,array[81]);
      next_board[swap_col*9+swap_row+1] := 2;
      update booth.hex_rooms r set board = next_board,turn = 1,winner = 0,last_move = swap_col*9+swap_row+1,
        revision = r.revision+1,updated_at = now() where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    elsif action = 'move' then
      player_side := case when room.host_key = session_hash then 1 else 2 end;
      square := (args->>'position')::integer;
      if room.closed or room.guest_key is null or room.turn <> player_side
         or room.revision is distinct from (args->>'revision')::integer
         or square is null or square not between 1 and 81 or room.board[square] <> 0 then
        return jsonb_build_object('error','현재 그 자리에 돌을 둘 수 없습니다.');
      end if;
      next_board := room.board;
      next_board[square] := player_side;
      won := case when booth.hex_won(next_board,player_side) then player_side else 0 end;
      next_turn := case when won <> 0 or array_position(next_board,0) is null then 0 else 3-player_side end;
      update booth.hex_rooms r set board = next_board,turn = next_turn,winner = won,last_move = square,
        revision = r.revision+1,updated_at = now() where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  else
    return jsonb_build_object('error','지원하지 않는 헥스 요청입니다.');
  end if;
  return jsonb_build_object('id',room.id,'code',room.code,'mode',room.mode,'board',room.board,
    'turn',room.turn,'winner',room.winner,'last',room.last_move,'revision',room.revision,
    'ready',room.guest_key is not null,'closed',room.closed,'side',case when room.host_key = session_hash then 1 else 2 end);
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','현재 대전 상태를 다시 확인해 주세요.');
end;
$$;

revoke all on function public.booth_hex(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_hex(text,jsonb,text) to anon;
notify pgrst,'reload schema';

commit;
