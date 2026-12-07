begin;

create table if not exists booth.omok_rooms (
  id uuid primary key references public.booth_room_events on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  mode text not null check (mode in ('quick','code')),
  host_key bytea not null references booth.sessions(token_hash) on delete cascade,
  guest_key bytea references booth.sessions(token_hash) on delete cascade,
  board integer[] not null default array_fill(0,array[225]) check (cardinality(board) = 225),
  turn integer not null default 1 check (turn between 0 and 2),
  winner integer not null default 0 check (winner between 0 and 2),
  last_move integer,
  revision integer not null default 0,
  closed boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create unique index if not exists omok_open_code on booth.omok_rooms(code) where not closed;
create index if not exists omok_queue on booth.omok_rooms(created_at) where mode = 'quick' and not closed and guest_key is null;
create index if not exists omok_host_key on booth.omok_rooms(host_key);
create index if not exists omok_guest_key on booth.omok_rooms(guest_key);
alter table booth.omok_rooms enable row level security;

create or replace function booth.omok_won(grid integer[], square integer, side integer)
returns boolean language plpgsql immutable set search_path = '' as $$
declare
  direction record;
  axis integer;
  r integer;
  c integer;
  run integer;
begin
  for direction in select dr,dc from (values (0,1),(1,0),(1,1),(1,-1)) as d(dr,dc) loop
    run := 1;
    for axis in -1..1 by 2 loop
      r := (square-1)/15 + axis*direction.dr;
      c := (square-1)%15 + axis*direction.dc;
      while r between 0 and 14 and c between 0 and 14 and grid[r*15+c+1] = side loop
        run := run + 1;
        r := r + axis*direction.dr;
        c := c + axis*direction.dc;
      end loop;
    end loop;
    if run >= 5 then return true; end if;
  end loop;
  return false;
end;
$$;

create or replace function public.booth_omok(action text,args jsonb,token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  access_status jsonb;
  session_hash bytea;
  actor_id uuid;
  room booth.omok_rooms;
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
    perform pg_advisory_xact_lock(hashtext('booth-omok-matching'));
    update booth.omok_rooms r set closed = true
      where not r.closed and r.updated_at < now()-interval '30 minutes';
    delete from booth.omok_rooms r where r.updated_at < now()-interval '2 hours';
    delete from public.booth_room_events e
      where not exists (select 1 from booth.omok_rooms r where r.id = e.id)
        and not exists (select 1 from booth.rooms legacy where legacy.id = e.id);

    if action = 'quick' then
      select r.* into room from booth.omok_rooms r
        where r.mode = 'quick' and not r.closed and r.turn > 0
          and session_hash in (r.host_key,r.guest_key)
        order by r.created_at desc limit 1 for update;
      if not found then
        select r.* into room from booth.omok_rooms r
          join booth.sessions host on host.token_hash = r.host_key
          where r.mode = 'quick' and not r.closed and r.guest_key is null
            and host.account_id <> actor_id and host.seen_at > now()-interval '75 seconds'
            and host.expires_at > now()
          order by r.created_at limit 1 for update of r;
        if found then
          update booth.omok_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
            where r.id = room.id returning * into room;
          update public.booth_room_events set revision = room.revision where id = room.id;
        end if;
      end if;
    end if;
    if room.id is null then
      select lpad(n::text,4,'0') into new_code from generate_series(0,9999) g(n)
        where not exists (select 1 from booth.omok_rooms r where r.code = lpad(n::text,4,'0') and not r.closed)
        order by random() limit 1;
      if not found then return jsonb_build_object('error','지금 사용할 수 있는 방 코드가 없습니다.'); end if;
      insert into public.booth_room_events default values returning id into room_id;
      insert into booth.omok_rooms (id,code,mode,host_key)
        values (room_id,new_code,case when action = 'quick' then 'quick' else 'code' end,session_hash)
        returning * into room;
    end if;
  elsif action = 'join' then
    select r.* into room from booth.omok_rooms r
      join booth.sessions host on host.token_hash = r.host_key
      where r.code = args->>'code' and r.mode = 'code' and not r.closed
        and r.updated_at > now()-interval '30 minutes'
        and host.expires_at > now() and host.seen_at > now()-interval '75 seconds'
      for update of r;
    if not found then return jsonb_build_object('error','열려 있는 오목 방을 찾지 못했습니다.'); end if;
    if room.host_key is distinct from session_hash and room.guest_key is distinct from session_hash then
      if room.guest_key is not null then return jsonb_build_object('error','이미 두 명이 참가 중입니다.'); end if;
      if exists (select 1 from booth.sessions s where s.token_hash = room.host_key and s.account_id = actor_id) then
        return jsonb_build_object('error','다른 학생 계정으로 참가해 주세요.');
      end if;
      update booth.omok_rooms r set guest_key = session_hash,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  elsif action in ('get','move','leave') then
    select r.* into room from booth.omok_rooms r
      where r.id = (args->>'id')::uuid and session_hash in (r.host_key,r.guest_key)
      for update;
    if not found or room.updated_at <= now()-interval '30 minutes' then
      return jsonb_build_object('error','방이 종료되었거나 상대의 세션이 끝났습니다.','unavailable',true);
    end if;
    if action = 'leave' and not room.closed then
      update booth.omok_rooms r set closed = true,revision = r.revision+1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    elsif action = 'move' then
      player_side := case when room.host_key = session_hash then 1 else 2 end;
      square := (args->>'position')::integer;
      if room.closed or room.guest_key is null or room.turn <> player_side
         or room.revision is distinct from (args->>'revision')::integer
         or square is null or square not between 1 and 225 or room.board[square] <> 0 then
        return jsonb_build_object('error','현재 그 자리에 돌을 둘 수 없습니다.');
      end if;
      next_board := room.board;
      next_board[square] := player_side;
      won := case when booth.omok_won(next_board,square,player_side) then player_side else 0 end;
      next_turn := case when won <> 0 or array_position(next_board,0) is null then 0 else 3-player_side end;
      update booth.omok_rooms r set board = next_board,turn = next_turn,winner = won,last_move = square,
        revision = r.revision+1,updated_at = now() where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  else
    return jsonb_build_object('error','지원하지 않는 오목 요청입니다.');
  end if;
  return jsonb_build_object('id',room.id,'code',room.code,'mode',room.mode,'board',room.board,
    'turn',room.turn,'winner',room.winner,'last',room.last_move,'revision',room.revision,
    'ready',room.guest_key is not null,'closed',room.closed,'side',case when room.host_key = session_hash then 1 else 2 end);
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','현재 대전 상태를 다시 확인해 주세요.');
end;
$$;

revoke all on function public.booth_omok(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_omok(text,jsonb,text) to anon;
notify pgrst,'reload schema';

commit;
