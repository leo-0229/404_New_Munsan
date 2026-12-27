-- 간식 재고(맛별) + 이수 간식 + 직접 지급 기록(선생님·특별 간식)
-- schema.sql, guestbook-name-only.sql, omok.sql, rewards.sql, hex.sql, portfolio.sql을 적용한 뒤 SQL Editor에서 이 파일 전체를 한 번 실행합니다.
-- 여러 번 실행해도 안전합니다. 재고 수량은 처음 실행할 때만 넣습니다. rewards.sql이나 portfolio.sql을 다시 실행했다면 이 파일도 다시 실행해 주세요.
begin;

-- 1) 학생이 받을 간식은 종류(마이쮸/초코바)로만 기록하고, 맛은 도장 데스크에서 건넬 때 고릅니다.
--    reward_items.stock은 이제 쓰지 않습니다. 실제 재고는 아래 booth.snacks입니다.
alter table booth.reward_items drop constraint if exists reward_items_item_check;
insert into booth.reward_items (item, label, stock) values ('choco','초코바',0) on conflict do nothing;
update booth.rewards set item = 'choco' where item = 'twix';
delete from booth.reward_items where item = 'twix';

-- complete(이수), typing_goal(타자 목표 타수), *_best(부스 최고 기록). start, complete_choco는 예전 규칙으로 쌓인 기록을 위해 남겨 둡니다.
alter table booth.rewards drop constraint if exists rewards_kind_check;
alter table booth.rewards add constraint rewards_kind_check
  check (kind in ('start','complete','complete_choco','typing_goal','typing_best','flight_best'));

-- 2) 실제 재고. special은 자동으로 주지 않고 직접 지급으로만 나갑니다.
create table if not exists booth.snacks (
  item text primary key,
  grp text not null check (grp in ('maichew','choco','special')),
  label text not null,
  stock integer not null check (stock between 0 and 100000),
  place integer not null
);
alter table booth.snacks enable row level security;
insert into booth.snacks (item, grp, label, stock, place) values
  ('chew_grape','maichew','마이쮸 포도',140,1),
  ('chew_peach','maichew','마이쮸 복숭아',110,2),
  ('chew_apple','maichew','마이쮸 사과',155,3),
  ('chew_strawberry','maichew','마이쮸 딸기',130,4),
  ('twix','choco','트윅스',130,5),
  ('kitkat','choco','킷캣',50,6),
  ('ferrero','special','페레로로쉐(3구)',48,7)
  on conflict do nothing;

-- 나간 간식 장부. 계정을 지워도 재고가 되살아나지 않도록 기록은 남깁니다.
create table if not exists booth.handouts (
  id uuid primary key default gen_random_uuid(),
  item text not null references booth.snacks,
  quantity integer not null check (quantity between 1 and 100),
  source text not null check (source in ('reward','teacher','special','etc')),
  account_id uuid references booth.accounts on delete set null,
  recipient text not null check (char_length(recipient) between 1 and 80),
  note text not null default '' check (char_length(note) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists handouts_item on booth.handouts (item);
create index if not exists handouts_account on booth.handouts (account_id);
alter table booth.handouts enable row level security;

create or replace function booth.snack_left(snack text)
returns integer language sql stable security definer set search_path = '' as $$
  select s.stock - coalesce((select sum(h.quantity) from booth.handouts h where h.item = s.item),0)::integer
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

-- 3) 받을 간식 기록. 같은 이유로는 계정당 한 번이며, 재고가 모자라면 남은 만큼만 줍니다.
drop function if exists booth.grant_reward(uuid,text,text);
create or replace function booth.grant_reward(person uuid, reward_kind text, reward_item text, amount integer default 1)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  given integer;
begin
  if exists (select 1 from booth.rewards where account_id = person and kind = reward_kind) then return false; end if;
  perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  given := least(amount, booth.group_free(reward_item));
  if given < 1 then return false; end if;
  insert into booth.rewards (account_id, kind, item, quantity) values (person, reward_kind, reward_item, given)
    on conflict (account_id, kind) do nothing;
  return found;
end $$;
revoke all on function booth.grant_reward(uuid,text,text,integer) from public, anon, authenticated;

-- 이수(필수 3개 포함 서로 다른 체험 6개 이상)하면 한 사람에 간식 1개. 마이쮸가 다 나가면 초코바로 줍니다.
-- 예전 규칙(체험 3개·이수 간식)으로 이미 받은 사람에게는 또 주지 않습니다. 이번에 새로 생긴 것만 돌려줍니다.
create or replace function booth.settle_rewards(person uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  fresh text[] := '{}';
begin
  if booth.is_complete(person) and not exists (select 1 from booth.rewards r
       where r.account_id = person and r.kind in ('start','complete','complete_choco'))
     and (booth.grant_reward(person,'complete','maichew',1) or booth.grant_reward(person,'complete','choco',1)) then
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
  if game_id is null or game_id not in ('typing','flight','chance','quiz','stats','omok','tetris','hex','portfolio','binary') then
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
  saved jsonb;
  best boolean;
  worthy boolean;
  fresh text[] := '{}';
begin
  visitor := booth.session_account(token);
  if visitor.id is null then return jsonb_build_object('error','다시 로그인해 주세요.','expired',true); end if;
  perform pg_advisory_xact_lock(hashtext('booth-best:' || coalesce(game,'')));
  select max(r.score) into previous from booth.records r join booth.accounts a on a.id = r.account_id
    where r.game = booth_record.game and not a.disabled and not a.admin;
  saved := public.booth_api('record',jsonb_build_object('game',game,'score',score,'accuracy',accuracy),token);
  if saved ? 'error' then return saved; end if;
  best := not visitor.admin and game in ('typing','flight') and score > coalesce(previous,0)
    and (game = 'flight' or coalesce(accuracy,0) >= 85);
  worthy := not visitor.admin and ((game = 'typing' and score >= goal_speed and coalesce(accuracy,0) >= 85)
    or (game = 'flight' and score >= flight_floor));
  if worthy and game = 'typing' and booth.grant_reward(visitor.id,'typing_goal','choco',1) then
    fresh := fresh || 'typing_goal'::text;
  end if;
  if worthy and best and booth.grant_reward(visitor.id,game || '_best','choco',best_amount) then
    fresh := fresh || (game || '_best');
  end if;
  return jsonb_build_object('best',best,'granted',cardinality(fresh) > 0,'previous',previous,
    'fresh',coalesce((select jsonb_agg(jsonb_build_object('kind',r.kind,'item',r.item,'label',i.label,'quantity',r.quantity) order by r.kind)
      from booth.rewards r join booth.reward_items i on i.item = r.item
      where r.account_id = visitor.id and r.kind = any(fresh)),'[]'::jsonb));
end $$;
revoke all on function public.booth_record(text,text,integer,integer) from public, anon, authenticated;
grant execute on function public.booth_record(text,text,integer,integer) to anon;

-- 4) 도장 데스크: 맛을 골라 건네기, 직접 지급, 남은 수 맞추기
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
  if action in ('hand','unhand','give','cancel','count') then
    perform pg_advisory_xact_lock(hashtext('booth-reward-stock'));
  end if;

  if action = 'hand' then
    -- args: {id, picks:{chew_grape:1, twix:1}}
    select a.* into target from booth.accounts a where a.id = (args->>'id')::uuid;
    if not exists (select 1 from booth.rewards r where r.account_id = target.id and r.handed_at is null) then
      return jsonb_build_object('error','이미 건넸거나 받을 간식이 없어요.');
    end if;
    if exists (select 1 from jsonb_each_text(coalesce(args->'picks','{}'::jsonb)) p
        left join booth.snacks s on s.item = p.key
        where s.item is null or s.grp = 'special' or p.value::integer < 1) then
      return jsonb_build_object('error','고른 간식을 다시 확인해 주세요.');
    end if;
    for owed in select g.grp, i.label,
        coalesce((select sum(r.quantity) from booth.rewards r
          where r.account_id = target.id and r.item = g.grp and r.handed_at is null),0)::integer as quantity
      from (values ('maichew'),('choco')) g(grp) join booth.reward_items i on i.item = g.grp loop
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
        raise exception using errcode = 'P0404', message = format('%s 재고가 모자라요. 다른 맛을 골라 주세요.',pick.label);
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
    if coalesce(args->>'source','') not in ('teacher','special','etc') then return jsonb_build_object('error','받는 사람 구분을 골라 주세요.'); end if;
    if booth.snack_left(snack.item) < amount then
      return jsonb_build_object('error',format('%s은(는) %s개 남았어요.',snack.label,booth.snack_left(snack.item)));
    end if;
    if snack.grp <> 'special' and booth.group_free(snack.grp) < amount then
      return jsonb_build_object('error',format('줄 선 학생 몫을 빼면 %s개까지 줄 수 있어요.',greatest(0,booth.group_free(snack.grp))));
    end if;
    insert into booth.handouts (item, quantity, source, recipient, note)
      values (snack.item, amount, args->>'source', who, btrim(coalesce(args->>'note','')));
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
          case when r.game = 'lotto' then r.score else -r.score end, r.accuracy desc nulls last, r.created_at, r.id) as place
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
        'left',booth.snack_left(s.item)) order by s.place) from booth.snacks s),
    'groups',(select jsonb_agg(jsonb_build_object('grp',i.item,'label',i.label,'free',booth.group_free(i.item),
        'owed',coalesce((select sum(r.quantity) from booth.rewards r where r.item = i.item and r.handed_at is null),0))
        order by i.item desc) from booth.reward_items i where i.item in ('maichew','choco')),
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

revoke all on function public.booth_experience_complete(text,text) from public, anon, authenticated;
grant execute on function public.booth_experience_complete(text,text) to anon;
revoke all on function public.booth_me(text) from public, anon, authenticated;
grant execute on function public.booth_me(text) to anon;
revoke all on function public.booth_desk(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.booth_desk(text,text,jsonb) to anon;
notify pgrst, 'reload schema';
commit;
