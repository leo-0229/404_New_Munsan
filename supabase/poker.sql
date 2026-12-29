-- 온라인 텍사스 홀덤 (공개 방 · 2~6명)
-- snacks.sql까지 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다. 여러 번 실행해도 안전합니다.
-- 칩은 이 게임 안에서만 쓰는 숫자입니다. 간식, 랭킹, 이수와 이어지지 않습니다.
-- 카드 섞기, 차례, 판돈 계산은 모두 여기서 하고, 다른 사람의 패는 공개되기 전까지 보내지 않습니다.
begin;

create table if not exists booth.poker_rooms (
  id uuid primary key default gen_random_uuid(),
  no integer not null unique,                -- 화면에 보이는 방 번호
  start_chips integer not null check (start_chips between 10 and 1000),
  phase text not null default 'wait' check (phase in ('wait','preflop','flop','turn','river','done')),
  deck integer[] not null default '{}',      -- 남은 카드. 0~51 (숫자 = c/4: 0이 2, 12가 A / 무늬 = c%4)
  board integer[] not null default '{}',
  dealer integer not null default 0,
  turn integer,
  high integer not null default 0,           -- 이번 바퀴에서 맞춰야 할 금액
  min_raise integer not null default 2,
  deadline timestamptz,
  hand_no integer not null default 0,
  revision integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists booth.poker_seats (
  room_id uuid not null references booth.poker_rooms on delete cascade,
  seat integer not null check (seat between 1 and 6),
  account_id uuid unique references booth.accounts on delete set null, -- 비면 나간 사람. 한 사람은 한 방에만 앉습니다.
  chips integer not null check (chips >= 0),
  playing boolean not null default false,    -- 이번 판에 카드를 받았는지
  folded boolean not null default false,
  acted boolean not null default false,
  bet integer not null default 0,            -- 이번 바퀴에 낸 칩
  total integer not null default 0,          -- 이번 판에 낸 칩
  cards integer[] not null default '{}',
  shown boolean not null default false,
  won integer not null default 0,
  hand text not null default '',
  last text not null default '',
  seen_at timestamptz not null default now(),
  primary key (room_id, seat)
);
alter table booth.poker_rooms enable row level security;
alter table booth.poker_seats enable row level security;

-- 카드 7장에서 가장 좋은 5장의 점수. 배열을 앞에서부터 비교하면 그대로 승패가 됩니다.
-- 첫 칸: 8 스트레이트 플러시, 7 포카드, 6 풀하우스, 5 플러시, 4 스트레이트, 3 트리플, 2 투페어, 1 원페어, 0 하이카드
create or replace function booth.poker_straight(ranks integer[])
returns integer language sql immutable set search_path = '' as $$
  -- 가장 높은 스트레이트의 끝 숫자. A-2-3-4-5는 5(=3)로 셉니다.
  select max(t) from generate_series(3,12) t
    where ranks @> case when t = 3 then array[3,2,1,0,12] else array[t,t-1,t-2,t-3,t-4] end;
$$;
create or replace function booth.poker_score(cards integer[])
returns integer[] language plpgsql immutable set search_path = '' as $$
declare
  ranks integer[];    -- 서로 다른 숫자, 큰 것부터
  suited integer[];   -- 5장 이상 모인 무늬의 숫자, 큰 것부터
  top integer;
  a integer; b integer; an integer; bn integer;
begin
  select array_agg(distinct c/4 order by c/4 desc) into ranks from unnest(cards) c;
  select array_agg(c/4 order by c/4 desc) into suited from unnest(cards) c
    where c%4 = (select d%4 from unnest(cards) d group by d%4 having count(*) >= 5);
  if suited is not null then
    top := booth.poker_straight(suited);
    if top is not null then return array[8,top]; end if;
  end if;
  -- 가장 많이 모인 숫자(a)와 그다음(b)
  select r, n into a, an from (select c/4 r, count(*) n from unnest(cards) c group by 1) x order by n desc, r desc limit 1;
  select r, n into b, bn from (select c/4 r, count(*) n from unnest(cards) c group by 1) x where r <> a order by (n >= 2) desc, r desc limit 1;
  if an = 4 then return array[7,a,(select max(r) from unnest(ranks) r where r <> a)]; end if;
  if an = 3 and bn >= 2 then return array[6,a,b]; end if;
  if suited is not null then return 5 || suited[1:5]; end if;
  top := booth.poker_straight(ranks);
  if top is not null then return array[4,top]; end if;
  if an = 3 then return array[3,a] || (array_remove(ranks,a))[1:2]; end if;
  if an = 2 and bn = 2 then return array[2,a,b,(select max(r) from unnest(ranks) r where r not in (a,b))]; end if;
  if an = 2 then return array[1,a] || (array_remove(ranks,a))[1:3]; end if;
  return 0 || ranks[1:5];
end $$;

-- from_seat 다음부터 돌아가며 셀 때의 순서 (바로 다음 자리가 0)
create or replace function booth.poker_order(seat integer, from_seat integer)
returns integer language sql immutable set search_path = '' as $$ select (seat - from_seat + 11) % 6 $$;

-- 판돈 나누기. 올인한 사람은 자기가 낸 만큼까지만 가져갑니다(사이드 팟).
create or replace function booth.poker_finish(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  room booth.poker_rooms;
  live integer;
  level integer;
  prev integer := 0;
  top integer;
  pot integer;
  payers integer;
  best integer[];
  winners integer[];
  share integer;
begin
  select r.* into room from booth.poker_rooms r where r.id = target;
  select count(*), max(s.total) into live, top from booth.poker_seats s where s.room_id = target and s.playing and not s.folded;
  if live > 1 then
    update booth.poker_seats s set shown = true,
        hand = (array['하이카드','원페어','투페어','트리플','스트레이트','플러시','풀하우스','포카드','스트레이트 플러시'])[(booth.poker_score(s.cards || room.board))[1]+1]
      where s.room_id = target and s.playing and not s.folded;
  end if;
  for level in select distinct s.total from booth.poker_seats s where s.room_id = target and s.playing and not s.folded order by 1 loop
    -- 마지막 몫에는 접은 사람이 더 낸 칩까지 넣습니다.
    select coalesce(sum(greatest(0,case when level = top then s.total else least(s.total,level) end - prev)),0), count(*) filter (where s.total > prev)
      into pot, payers from booth.poker_seats s where s.room_id = target and s.playing;
    if live > 1 and payers = 1 then
      -- 아무도 맞추지 못한 칩은 이긴 것이 아니라 돌려받는 것입니다.
      update booth.poker_seats s set chips = s.chips + pot where s.room_id = target and s.playing and not s.folded and s.total >= level;
    elsif pot > 0 then
      if live > 1 then
        select max(booth.poker_score(s.cards || room.board)) into best from booth.poker_seats s
          where s.room_id = target and s.playing and not s.folded and s.total >= level;
      end if;
      select array_agg(s.seat order by booth.poker_order(s.seat,room.dealer)) into winners from booth.poker_seats s
        where s.room_id = target and s.playing and not s.folded and s.total >= level
          and (live = 1 or booth.poker_score(s.cards || room.board) = best);
      share := pot / cardinality(winners);
      -- 나누어떨어지지 않는 칩은 딜러 다음 자리부터 하나씩 줍니다.
      update booth.poker_seats s set chips = s.chips + x.gain, won = s.won + x.gain
        from (select w.seat, share + case when w.n <= pot % cardinality(winners) then 1 else 0 end as gain
          from unnest(winners) with ordinality w(seat,n)) x
        where s.room_id = target and s.seat = x.seat;
    end if;
    prev := level;
  end loop;
  update booth.poker_seats s set bet = 0, acted = false where s.room_id = target;
  update booth.poker_rooms r set phase = 'done', turn = null, deadline = null, deck = '{}', high = 0 where r.id = target;
  delete from booth.poker_seats s where s.room_id = target and s.account_id is null;
end $$;

-- from_seat 다음 차례를 찾습니다. 모두 냈으면 카드를 더 깔고, 끝났으면 판돈을 나눕니다.
create or replace function booth.poker_advance(target uuid, from_seat integer)
returns void language plpgsql security definer set search_path = '' as $$
declare
  room booth.poker_rooms;
  live integer;
  rich integer;   -- 접지 않았고 칩이 남은 사람 수
  next_seat integer;
  start_from integer := from_seat;
  draw integer;
begin
  loop
    select r.* into room from booth.poker_rooms r where r.id = target;
    select count(*), count(*) filter (where s.chips > 0) into live, rich
      from booth.poker_seats s where s.room_id = target and s.playing and not s.folded;
    if live <= 1 then perform booth.poker_finish(target); return; end if;
    select s.seat into next_seat from booth.poker_seats s
      where s.room_id = target and s.playing and not s.folded and s.chips > 0
        and (s.bet < room.high or (rich > 1 and not s.acted))
      order by booth.poker_order(s.seat,start_from) limit 1;
    if found then
      update booth.poker_rooms r set turn = next_seat, deadline = now() + interval '30 seconds' where r.id = target;
      return;
    end if;
    if room.phase = 'river' then perform booth.poker_finish(target); return; end if;
    draw := case when room.phase = 'preflop' then 3 else 1 end;
    update booth.poker_seats s set bet = 0, acted = false, last = case when s.folded or s.chips = 0 then s.last else '' end where s.room_id = target;
    update booth.poker_rooms r set board = r.board || r.deck[1:draw], deck = r.deck[draw+1:], high = 0, min_raise = 2,
      phase = case r.phase when 'preflop' then 'flop' when 'flop' then 'turn' else 'river' end where r.id = target;
    start_from := room.dealer;
  end loop;
end $$;

-- 나간 사람과 시간이 지난 차례를 정리합니다. 방을 볼 때마다 먼저 부릅니다.
create or replace function booth.poker_tick(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  room booth.poker_rooms;
  changed integer;
  live integer;
begin
  select r.* into room from booth.poker_rooms r where r.id = target;
  if room.phase in ('wait','done') then
    delete from booth.poker_seats s where s.room_id = target and (s.account_id is null or s.seen_at < now() - interval '90 seconds');
    get diagnostics changed = row_count;
  else
    update booth.poker_seats s set folded = true, last = '나감' where s.room_id = target and s.account_id is null and s.playing and not s.folded;
    get diagnostics changed = row_count;
    delete from booth.poker_seats s where s.room_id = target and s.account_id is null and not s.playing;
    if changed > 0 then
      select count(*) into live from booth.poker_seats s where s.room_id = target and s.playing and not s.folded;
      if live <= 1 or exists (select 1 from booth.poker_seats s where s.room_id = target and s.seat = room.turn and s.folded) then
        perform booth.poker_advance(target,room.turn);
      end if;
    elsif room.deadline < now() then
      update booth.poker_seats s set acted = true, folded = s.bet < room.high,
          last = case when s.bet < room.high then '시간 초과 · 폴드' else '시간 초과 · 체크' end
        where s.room_id = target and s.seat = room.turn;
      perform booth.poker_advance(target,room.turn);
      changed := 1;
    end if;
  end if;
  if changed > 0 then update booth.poker_rooms r set revision = r.revision + 1 where r.id = target; end if;
end $$;

create or replace function booth.poker_view(target uuid, viewer uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id',r.id,'no',r.no,'phase',r.phase,'board',r.board,'start_chips',r.start_chips,'dealer',r.dealer,
    'turn',r.turn,'high',r.high,'min_to',r.high + r.min_raise,'hand_no',r.hand_no,'revision',r.revision,
    'left',greatest(0,ceil(extract(epoch from r.deadline - now())))::integer,
    'pot',(select coalesce(sum(s.total),0) from booth.poker_seats s where s.room_id = r.id),
    'you',(select s.seat from booth.poker_seats s where s.room_id = r.id and s.account_id = viewer),
    -- 모자란 올인으로 차례가 다시 왔거나, 다른 사람이 모두 올인이면 올릴 수 없습니다.
    'can_raise',coalesce((select not s.acted and exists (select 1 from booth.poker_seats o where o.room_id = r.id and o.seat <> s.seat and o.playing and not o.folded and o.chips > 0)
      from booth.poker_seats s where s.room_id = r.id and s.account_id = viewer and s.seat = r.turn),false),
    'seats',coalesce((select jsonb_agg(jsonb_build_object('seat',s.seat,
        'name',case when a.id is null then '나간 사람' when char_length(a.name) <= 1 then a.name when char_length(a.name) = 2 then left(a.name,1) || '•'
          else left(a.name,1) || repeat('•',char_length(a.name)-2) || right(a.name,1) end,
        'avatar',a.avatar,'chips',s.chips,'bet',s.bet,'playing',s.playing,'folded',s.folded,'won',s.won,'hand',s.hand,'last',s.last,
        'cards',case when s.shown or s.account_id = viewer then s.cards else '{}'::integer[] end) order by s.seat)
      from booth.poker_seats s left join booth.accounts a on a.id = s.account_id where s.room_id = r.id),'[]'::jsonb))
  from booth.poker_rooms r where r.id = target;
$$;

create or replace function public.booth_poker(action text, args jsonb, token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  visitor booth.accounts;
  room booth.poker_rooms;
  mine booth.poker_seats;
  amount integer;
  move text;
  free_seat integer;
  small integer;
  big integer;
  dealt integer;
  old_room uuid;
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;

  if action = 'list' then
    return jsonb_build_object('mine',(select s.room_id from booth.poker_seats s where s.account_id = visitor.id),
      'rooms',coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'no',x.no,'start_chips',x.start_chips,'players',x.players,
          'going',x.phase not in ('wait','done')) order by x.no) from (
        select r.*, (select count(*) from booth.poker_seats s where s.room_id = r.id and s.account_id is not null
          and s.seen_at > now() - interval '90 seconds') as players from booth.poker_rooms r) x where x.players > 0),'[]'::jsonb));
  end if;

  if action in ('create','join') then
    perform pg_advisory_xact_lock(hashtext('booth-poker-lobby'));
    delete from booth.poker_rooms r where not exists (select 1 from booth.poker_seats s
      where s.room_id = r.id and s.account_id is not null and s.seen_at > now() - interval '5 minutes');
    select s.room_id into old_room from booth.poker_seats s where s.account_id = visitor.id;
    if action = 'create' then
      amount := coalesce((args->>'chips')::integer,20);
      if amount not between 10 and 1000 then return jsonb_build_object('error','시작 칩은 10~1000개로 정해 주세요.'); end if;
      if (select count(*) from booth.poker_rooms) >= 30 then return jsonb_build_object('error','방이 너무 많아요. 열려 있는 방에 들어가 주세요.'); end if;
    else
      select r.* into room from booth.poker_rooms r where r.id = (args->>'id')::uuid for update;
      if not found then return jsonb_build_object('error','방이 없어졌어요.','unavailable',true); end if;
      if old_room = room.id then
        update booth.poker_seats s set seen_at = now() where s.account_id = visitor.id;
        return booth.poker_view(room.id,visitor.id);
      end if;
      perform booth.poker_tick(room.id);
      select min(n) into free_seat from generate_series(1,6) n where not exists (select 1 from booth.poker_seats s where s.room_id = room.id and s.seat = n);
      if free_seat is null then return jsonb_build_object('error','자리가 꽉 찼어요.'); end if;
    end if;
    -- 다른 방에 앉아 있었다면 먼저 일어납니다.
    if old_room is not null then
      perform 1 from booth.poker_rooms r where r.id = old_room for update;
      update booth.poker_seats s set account_id = null where s.account_id = visitor.id;
      perform booth.poker_tick(old_room);
    end if;
    if action = 'create' then
      insert into booth.poker_rooms (no,start_chips)
        select min(n), amount from generate_series(1,100) n where not exists (select 1 from booth.poker_rooms r where r.no = n)
        returning * into room;
      free_seat := 1;
    end if;
    insert into booth.poker_seats (room_id,seat,account_id,chips) values (room.id,free_seat,visitor.id,room.start_chips);
    update booth.poker_rooms r set revision = r.revision + 1 where r.id = room.id;
    return booth.poker_view(room.id,visitor.id);
  end if;

  if action not in ('get','start','act','rebuy','leave') then return jsonb_build_object('error','지원하지 않는 포커 요청입니다.'); end if;
  select r.* into room from booth.poker_rooms r where r.id = (args->>'id')::uuid for update;
  update booth.poker_seats s set seen_at = now() where s.room_id = room.id and s.account_id = visitor.id returning * into mine;
  if mine.room_id is null then
    return jsonb_build_object('error','방에서 나왔거나 방이 없어졌어요.','unavailable',true);
  end if;

  if action = 'leave' then
    update booth.poker_seats s set account_id = null where s.room_id = room.id and s.account_id = visitor.id;
    perform booth.poker_tick(room.id);
    delete from booth.poker_rooms r where r.id = room.id and not exists (select 1 from booth.poker_seats s where s.room_id = r.id and s.account_id is not null);
    return '{}'::jsonb;
  end if;

  perform booth.poker_tick(room.id);
  if action = 'get' then return booth.poker_view(room.id,visitor.id); end if;
  select r.* into room from booth.poker_rooms r where r.id = room.id;
  select s.* into mine from booth.poker_seats s where s.room_id = room.id and s.account_id = visitor.id;

  if action = 'rebuy' then
    if room.phase not in ('wait','done') and mine.playing then return jsonb_build_object('error','이번 판이 끝나면 받을 수 있어요.'); end if;
    if mine.chips > 0 then return jsonb_build_object('error','칩이 남아 있어요.'); end if;
    update booth.poker_seats s set chips = room.start_chips where s.room_id = room.id and s.seat = mine.seat;
  elsif action = 'start' then
    -- 두 사람이 같이 눌러도 한 번만 시작합니다.
    if room.phase not in ('wait','done') then return booth.poker_view(room.id,visitor.id); end if;
    select count(*) into dealt from booth.poker_seats s where s.room_id = room.id and s.chips > 0;
    if dealt < 2 then return jsonb_build_object('error','칩이 있는 사람이 두 명 이상이어야 시작할 수 있어요.'); end if;
    select array_agg(c order by gen_random_uuid()) into room.deck from generate_series(0,51) c;
    update booth.poker_seats s set playing = s.chips > 0, folded = false, acted = false, bet = 0, total = 0,
        cards = '{}', shown = false, won = 0, hand = '', last = '' where s.room_id = room.id;
    update booth.poker_seats s set cards = room.deck[x.n*2-1:x.n*2]
      from (select p.seat, row_number() over (order by p.seat)::integer n from booth.poker_seats p where p.room_id = room.id and p.playing) x
      where s.room_id = room.id and s.seat = x.seat;
    select s.seat into room.dealer from booth.poker_seats s where s.room_id = room.id and s.playing order by booth.poker_order(s.seat,room.dealer) limit 1;
    -- 둘이서 하면 딜러가 작은 블라인드이고 먼저 합니다.
    select s.seat into small from booth.poker_seats s where s.room_id = room.id and s.playing
      order by case when dealt = 2 and s.seat = room.dealer then -1 else booth.poker_order(s.seat,room.dealer) end limit 1;
    select s.seat into big from booth.poker_seats s where s.room_id = room.id and s.playing order by booth.poker_order(s.seat,small) limit 1;
    update booth.poker_seats s set bet = least(s.chips,x.blind), total = least(s.chips,x.blind), chips = s.chips - least(s.chips,x.blind), last = x.label
      from (values (small,1,'스몰 블라인드'),(big,2,'빅 블라인드')) x(seat,blind,label) where s.room_id = room.id and s.seat = x.seat;
    update booth.poker_rooms r set phase = 'preflop', deck = room.deck[dealt*2+1:], board = '{}', dealer = room.dealer,
      high = 2, min_raise = 2, hand_no = r.hand_no + 1 where r.id = room.id;
    perform booth.poker_advance(room.id,big);
  else
    -- act: {id, revision, move, to}
    if room.turn is distinct from mine.seat or room.revision is distinct from (args->>'revision')::integer then
      return jsonb_build_object('error','차례가 바뀌었어요. 화면을 다시 확인해 주세요.');
    end if;
    move := args->>'move';
    if move = 'fold' then
      update booth.poker_seats s set folded = true, acted = true, last = '폴드' where s.room_id = room.id and s.seat = mine.seat;
    elsif move = 'call' then
      -- 낼 것이 없으면 체크, 모자라면 올인입니다.
      amount := least(mine.chips,greatest(0,room.high - mine.bet));
      update booth.poker_seats s set chips = s.chips - amount, bet = s.bet + amount, total = s.total + amount, acted = true,
        last = case when amount = 0 then '체크' when amount = mine.chips then '올인' else '콜 ' || amount end where s.room_id = room.id and s.seat = mine.seat;
    elsif move = 'raise' then
      amount := (args->>'to')::integer;  -- 이번 바퀴에 낸 칩의 합계가 될 수
      if not (booth.poker_view(room.id,visitor.id)->>'can_raise')::boolean then return jsonb_build_object('error','지금은 올릴 수 없어요.'); end if;
      if amount is null or amount <= room.high or amount > mine.bet + mine.chips
         or (amount < room.high + room.min_raise and amount <> mine.bet + mine.chips) then
        return jsonb_build_object('error','올릴 칩 수를 다시 확인해 주세요.');
      end if;
      if amount >= room.high + room.min_raise then
        update booth.poker_seats s set acted = false where s.room_id = room.id;
        update booth.poker_rooms r set min_raise = amount - room.high where r.id = room.id;
      end if;
      update booth.poker_rooms r set high = amount where r.id = room.id;
      update booth.poker_seats s set chips = s.chips - (amount - s.bet), total = s.total + amount - s.bet, bet = amount, acted = true,
        last = case when amount = mine.bet + mine.chips then '올인' when room.high = 0 then '베팅 ' || amount else '레이즈 ' || amount end
        where s.room_id = room.id and s.seat = mine.seat;
    else
      return jsonb_build_object('error','지원하지 않는 포커 요청입니다.');
    end if;
    perform booth.poker_advance(room.id,mine.seat);
  end if;
  update booth.poker_rooms r set revision = r.revision + 1 where r.id = room.id;
  return booth.poker_view(room.id,visitor.id);
exception
  when data_exception or integrity_constraint_violation then
    return jsonb_build_object('error','현재 방 상태를 다시 확인해 주세요.');
end $$;

revoke all on function booth.poker_straight(integer[]), booth.poker_score(integer[]), booth.poker_order(integer,integer),
  booth.poker_finish(uuid), booth.poker_advance(uuid,integer), booth.poker_tick(uuid), booth.poker_view(uuid,uuid) from public, anon, authenticated;
revoke all on function public.booth_poker(text,jsonb,text) from public, anon, authenticated;
grant execute on function public.booth_poker(text,jsonb,text) to anon;
commit;
