begin;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema booth;
revoke all on schema booth from public, anon, authenticated;

create table booth.accounts (
  id uuid primary key default gen_random_uuid(),
  student_no text not null unique,
  name text not null,
  password_hash text not null,
  admin boolean not null default false,
  disabled boolean not null default false,
  failures integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now()
);
create table booth.sessions (
  token_hash bytea primary key,
  account_id uuid not null references booth.accounts on delete cascade,
  seen_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '8 hours'
);
create index on booth.sessions (account_id);
create table booth.records (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references booth.accounts on delete cascade,
  game text not null check (game in ('typing','flight','lotto')),
  score integer not null check (score between 0 and 2147483647),
  accuracy integer check (accuracy between 0 and 100),
  created_at timestamptz not null default now(),
  unique (account_id,game)
);
create table booth.guestbook (
  id uuid primary key default gen_random_uuid(),
  account_id uuid references booth.accounts on delete set null,
  name text not null,
  student_no text not null,
  message text not null check (char_length(message) between 1 and 200),
  interested boolean not null,
  created_at timestamptz not null default now()
);
create table booth.exhibits (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('entry','portfolio')),
  title text not null check (char_length(title) between 1 and 80),
  description text not null check (char_length(description) <= 500),
  url text not null check (char_length(url) <= 500 and url ~ '^https://[^[:space:]]+$'),
  created_at timestamptz not null default now()
);
create table booth.likes (
  exhibit_id uuid not null references booth.exhibits on delete cascade,
  account_id uuid not null references booth.accounts on delete cascade,
  primary key (exhibit_id,account_id)
);
-- Realtime 공개 행에는 방 코드, 보드, 학생 정보 없이 알림용 ID와 버전만 저장합니다.
create table public.booth_room_events (
  id uuid primary key default gen_random_uuid(),
  revision integer not null default 0
);
create table booth.rooms (
  id uuid primary key references public.booth_room_events on delete cascade,
  code text not null check (code ~ '^[0-9]{4}$'),
  player1 uuid not null references booth.accounts,
  player2 uuid references booth.accounts,
  board integer[] not null,
  turn integer not null default 1 check (turn in (0,1,2)),
  revision integer not null default 0,
  closed boolean not null default false,
  updated_at timestamptz not null default now()
);
create unique index room_open_code on booth.rooms(code) where not closed;
alter table booth.accounts enable row level security;
alter table booth.sessions enable row level security;
alter table booth.records enable row level security;
alter table booth.guestbook enable row level security;
alter table booth.exhibits enable row level security;
alter table booth.likes enable row level security;
alter table booth.rooms enable row level security;
alter table public.booth_room_events enable row level security;
revoke all on public.booth_room_events from public, anon, authenticated;
grant select on public.booth_room_events to anon;
create policy booth_room_event_read on public.booth_room_events for select to anon using (true);
alter publication supabase_realtime add table public.booth_room_events;

create function booth.flips(b integer[], square integer, side integer)
returns integer[] language plpgsql immutable set search_path = '' as $$
declare
  dr integer;
  dc integer;
  r integer;
  c integer;
  i integer;
  line integer[];
  result integer[] := '{}';
begin
  if square not between 1 and 64 or b[square] <> 0 then return result; end if;
  for dr in -1..1 loop
    for dc in -1..1 loop
      if dr = 0 and dc = 0 then continue; end if;
      r := (square - 1) / 8 + dr;
      c := (square - 1) % 8 + dc;
      line := '{}';
      while r between 0 and 7 and c between 0 and 7 loop
        i := r * 8 + c + 1;
        if b[i] = side then
          result := result || line;
          exit;
        end if;
        if b[i] = 0 then exit; end if;
        line := array_append(line, i);
        r := r + dr;
        c := c + dc;
      end loop;
    end loop;
  end loop;
  return result;
end $$;

create function public.booth_api(action text, args jsonb default '{}', token text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  a booth.accounts;
  room booth.rooms;
  key_hash bytea;
  new_token text;
  student text := btrim(coalesce(args->>'student_no',''));
  person text := btrim(coalesce(args->>'name',''));
  secret text := coalesce(args->>'password','');
  requested_kind text := args->>'kind';
  game_name text := args->>'game';
  points integer;
  accuracy_value integer;
  target uuid;
  room_code text;
  next_board integer[];
  pieces integer[];
  spot integer;
  side integer;
  player_side integer;
  result jsonb;
begin
  if action in ('register','login','admin_login') then
    if action = 'admin_login' then
      student := 'Admin';
      person := 'Admin';
      if char_length(secret) not between 12 and 64 or octet_length(secret) > 72 then
        return jsonb_build_object('error','관리자 비밀번호를 확인하세요.');
      end if;
    elsif student !~ '^[0-9]{3,12}$' or char_length(person) not between 1 and 30 or secret !~ '^[0-9]{4}$' then
      return jsonb_build_object('error','학번, 이름, 4자리 PIN을 확인하세요.');
    end if;
    if action = 'register' then
      perform pg_advisory_xact_lock(hashtext('booth-register:' || student));
      if exists (select 1 from booth.accounts x where x.student_no = student) then
        return jsonb_build_object('error','이미 등록된 학번입니다. 로그인해 주세요.');
      end if;
      insert into booth.accounts(student_no,name,password_hash)
        values (student,person,extensions.crypt(secret,extensions.gen_salt('bf',10))) returning * into a;
    else
      select * into a from booth.accounts x where x.student_no = student for update;
      if not found or a.disabled or a.admin <> (action = 'admin_login') then
        return jsonb_build_object('error','로그인 정보를 확인하세요.');
      end if;
      if a.locked_until > now() then
        return jsonb_build_object('error','시도 횟수를 초과했습니다. 15분 후 다시 시도하세요.');
      end if;
      if a.name <> person or extensions.crypt(secret,a.password_hash) <> a.password_hash then
        update booth.accounts set failures = case when a.locked_until is null then a.failures + 1 else 1 end,
          locked_until = case when a.locked_until is null and a.failures >= 4 then now() + interval '15 minutes' end
          where id = a.id;
        return jsonb_build_object('error','로그인 정보를 확인하세요.');
      end if;
      update booth.accounts set failures = 0, locked_until = null where id = a.id;
    end if;
    delete from booth.sessions where expires_at <= now() or seen_at < now() - interval '15 minutes';
    new_token := encode(extensions.gen_random_bytes(32),'hex');
    insert into booth.sessions(token_hash,account_id) values (extensions.digest(new_token,'sha256'),a.id);
    return jsonb_build_object('token',new_token,'name',a.name,'student_no',a.student_no,'admin',a.admin);
  end if;

  if action = 'exhibits' then
    select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('likes',
      (select count(*) from booth.likes l where l.exhibit_id = x.id)) order by x.created_at desc),'[]')
      into result from booth.exhibits x;
    return result;
  end if;
  if action = 'rank' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.place),'[]') into result
    from (
      select x.id,x.game,x.score,x.accuracy,left(a2.name,1) || '•' as name,
        row_number() over (partition by x.game order by
          case when x.game = 'lotto' then x.score else -x.score end, x.accuracy desc nulls last,x.created_at,x.id) as place
      from booth.records x join booth.accounts a2 on a2.id = x.account_id
      where x.game = game_name and not a2.disabled
    ) r where r.place <= 15;
    return result;
  end if;
  if action = 'online' and token is null then
    return jsonb_build_object('count',(select count(distinct s.account_id)
      from booth.sessions s join booth.accounts x on x.id = s.account_id
      where not x.disabled and not x.admin and s.expires_at > now() and s.seen_at > now() - interval '75 seconds'));
  end if;

  key_hash := extensions.digest(token,'sha256');
  -- 계정 행을 잠가 강제 종료와 진행 중인 쓰기 요청의 순서를 보장합니다.
  select x.* into a from booth.accounts x
    where not x.disabled and x.id = (select s.account_id from booth.sessions s where s.token_hash = key_hash)
    for update;
  if not found then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  update booth.sessions set seen_at = now() where token_hash = key_hash and expires_at > now()
    and seen_at > now() - interval '15 minutes';
  if not found then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  case action
    when 'ping' then return '{}'::jsonb;
    when 'logout' then
      delete from booth.sessions where token_hash = key_hash;
      return '{}'::jsonb;
    when 'online' then
      select jsonb_build_object('count',count(*),'people',
        case when a.admin then coalesce(jsonb_agg(to_jsonb(x)),'[]') else '[]'::jsonb end) into result
      from (select u.student_no,u.name from booth.accounts u where not u.disabled and not u.admin
        and exists (select 1 from booth.sessions s where s.account_id = u.id
                    and s.expires_at > now() and s.seen_at > now() - interval '75 seconds')
        order by u.student_no) x;
      return result;
    when 'guest' then
      insert into booth.guestbook(account_id,name,student_no,message,interested)
        values (a.id,a.name,a.student_no,btrim(args->>'message'),coalesce((args->>'interested')::boolean,false));
      delete from booth.sessions where token_hash = key_hash;
      return '{}'::jsonb;
    when 'like' then
      insert into booth.likes(exhibit_id,account_id)
        select id,a.id from booth.exhibits where id = (args->>'id')::uuid and booth.exhibits.kind = 'portfolio'
        on conflict do nothing;
      return '{}'::jsonb;
    when 'record' then
      points := (args->>'score')::integer;
      accuracy_value := (args->>'accuracy')::integer;
      if not coalesce((game_name = 'typing' and points between 1 and 1500 and accuracy_value between 0 and 100)
          or (game_name = 'flight' and points between 0 and 10000 and accuracy_value is null)
          or (game_name = 'lotto' and points > 0 and accuracy_value is null), false) then
        return jsonb_build_object('error','유효하지 않은 기록입니다.');
      end if;
      insert into booth.records as old(account_id,game,score,accuracy)
        values(a.id,game_name,points,accuracy_value)
        on conflict (account_id,game) do update set score = excluded.score,accuracy = excluded.accuracy,created_at = now()
        where (game_name = 'lotto' and excluded.score < old.score)
           or (game_name <> 'lotto' and (excluded.score > old.score
              or (excluded.score = old.score and excluded.accuracy > old.accuracy)));
      return '{}'::jsonb;
    else null;
  end case;

  if action = 'room_create' then
    perform pg_advisory_xact_lock(hashtext('booth-room-codes'));
    delete from public.booth_room_events where id in (
      select id from booth.rooms where updated_at <= now() - interval '2 hours'
    );
    update booth.rooms set closed = true where not closed and updated_at <= now() - interval '30 minutes';
    select lpad(n::text,4,'0') into room_code from generate_series(0,9999) g(n)
      where not exists (select 1 from booth.rooms r where r.code = lpad(n::text,4,'0') and not r.closed)
      order by random() limit 1;
    if not found then return jsonb_build_object('error','사용할 수 있는 방 코드가 없습니다.'); end if;
    next_board := array_fill(0,array[64]);
    next_board[28] := 2; next_board[29] := 1; next_board[36] := 1; next_board[37] := 2;
    insert into public.booth_room_events default values returning id into target;
    insert into booth.rooms(id,code,player1,board) values (target,room_code,a.id,next_board) returning * into room;
  elsif action = 'room_join' then
    select * into room from booth.rooms r where r.code = args->>'code' and not r.closed
      and r.updated_at > now() - interval '30 minutes' for update;
    if not found then return jsonb_build_object('error','열려 있는 방을 찾지 못했습니다.'); end if;
    if a.id <> room.player1 and room.player2 is distinct from a.id then
      if room.player2 is not null then return jsonb_build_object('error','이미 두 명이 참여 중입니다.'); end if;
      update booth.rooms set player2 = a.id,revision = revision + 1,updated_at = now()
        where id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  elsif action in ('room_get','room_move','room_leave') then
    select * into room from booth.rooms r where r.id = (args->>'id')::uuid
      and a.id in (r.player1,r.player2) for update;
    if not found or room.updated_at <= now() - interval '30 minutes' then
      return jsonb_build_object('error','방이 만료되었거나 찾을 수 없습니다.');
    end if;
    if action = 'room_leave' and not room.closed then
      update booth.rooms set closed = true,revision = revision + 1,updated_at = now()
        where id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    elsif action = 'room_move' then
      side := case when room.player1 = a.id then 1 else 2 end;
      spot := (args->>'position')::integer;
      if room.closed or room.player2 is null or side <> room.turn or room.revision is distinct from (args->>'revision')::integer
         or spot is null or spot not between 1 and 64 then
        return jsonb_build_object('error','현재는 그곳에 둘 수 없습니다.');
      end if;
      next_board := room.board;
      pieces := booth.flips(next_board,spot,side);
      if cardinality(pieces) = 0 then return jsonb_build_object('error','뒤집을 수 있는 돌이 없습니다.'); end if;
      next_board[spot] := side;
      foreach spot in array pieces loop next_board[spot] := side; end loop;
      if exists (select 1 from generate_series(1,64) s(i) where cardinality(booth.flips(next_board,i,3-side)) > 0) then
        side := 3-side;
      elsif not exists (select 1 from generate_series(1,64) s(i) where cardinality(booth.flips(next_board,i,side)) > 0) then
        side := 0;
      end if;
      update booth.rooms r set board = next_board,turn = side,revision = r.revision + 1,updated_at = now()
        where r.id = room.id returning * into room;
      update public.booth_room_events set revision = room.revision where id = room.id;
    end if;
  end if;
  if room.id is not null then
    player_side := case when room.player1 = a.id then 1 else 2 end;
    return jsonb_build_object('id',room.id,'code',room.code,'board',room.board,'turn',room.turn,
      'revision',room.revision,'ready',room.player2 is not null,'closed',room.closed,'side',player_side);
  end if;

  if not a.admin then return jsonb_build_object('error','관리자 권한이 필요합니다.'); end if;
  case action
    when 'admin_data' then
      return jsonb_build_object(
        'accounts',coalesce((select jsonb_agg(to_jsonb(x)) from (
          select id,student_no,name,disabled,exists(select 1 from booth.sessions s where s.account_id = u.id
            and s.seen_at > now() - interval '75 seconds' and s.expires_at > now()) as online
          from booth.accounts u where not admin order by student_no) x),'[]'),
        'guests',coalesce((select jsonb_agg(to_jsonb(g) order by g.created_at desc) from booth.guestbook g),'[]'),
        'records',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from (
          select x.*,u.name,u.student_no from booth.records x join booth.accounts u on u.id = x.account_id) r),'[]'));
    when 'account_action' then
      target := (args->>'id')::uuid;
      perform 1 from booth.accounts where id = target and not admin for update;
      if not found then return jsonb_build_object('error','학생 계정을 찾지 못했습니다.'); end if;
      if requested_kind in ('kick','disable','delete') then
        delete from booth.sessions where account_id = target;
        delete from public.booth_room_events where id in (
          select id from booth.rooms where target in (player1,player2)
        );
      end if;
      if requested_kind in ('disable','enable') then
        update booth.accounts set disabled = (requested_kind = 'disable'),failures = 0,locked_until = null where id = target;
      elsif requested_kind = 'unlock' then
        update booth.accounts set failures = 0,locked_until = null where id = target;
      elsif requested_kind = 'delete' then
        delete from booth.guestbook where account_id = target;
        delete from booth.accounts where id = target;
      end if;
    when 'record_delete' then delete from booth.records where id = (args->>'id')::uuid;
    when 'record_reset' then delete from booth.records where game = game_name;
    when 'guest_delete' then delete from booth.guestbook where id = (args->>'id')::uuid;
    when 'exhibit_delete' then delete from booth.exhibits where id = (args->>'id')::uuid;
    when 'exhibit_save' then
      if args->>'id' is null then
        insert into booth.exhibits(kind,title,description,url)
          values (requested_kind,btrim(args->>'title'),btrim(args->>'description'),btrim(args->>'url'));
      else
        update booth.exhibits set kind = requested_kind,title = btrim(args->>'title'),
          description = btrim(args->>'description'),url = btrim(args->>'url') where id = (args->>'id')::uuid;
      end if;
    else return jsonb_build_object('error','지원하지 않는 요청입니다.');
  end case;
  return '{}'::jsonb;
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','입력값 또는 현재 상태를 확인하고 다시 시도하세요.');
end $$;
revoke all on function public.booth_api(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_api(text,jsonb,text) to anon;
commit;
