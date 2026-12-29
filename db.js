import {SUPABASE_URL,SUPABASE_ANON_KEY} from './config.js';

const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
export let client;
if (configured) {
  try {
    const {createClient} = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}
    });
  } catch (error) {
    console.error('Supabase 초기화 실패', error);
  }
}

export const connectionHint = configured
  ? 'Supabase에 연결하지 못했습니다. 설정과 인터넷 연결을 확인하세요.'
  : '부스를 열려면 Supabase 연결 설정이 필요합니다.';

export async function request(action, args, user) {
  if (!client) throw new Error('Supabase를 연결하면 이용할 수 있어요.');
  const token = user?.token ?? null;
  const calls = {
    guest_sign:['booth_guest_sign',{token}],
    experience_complete:['booth_experience_complete',{token,game_id:args?.game}],
    record:['booth_record',{token,game:args?.game,score:args?.score,accuracy:args?.accuracy ?? null}],
    me:['booth_me',{token}],
    passport:['booth_passport',{token,avatar:args?.avatar ?? ''}],
    erase:['booth_erase',{token,pin:args?.pin ?? ''}],
    board:['booth_rank',{game:args?.game,size:args?.size ?? 10}],
    desk:['booth_desk',{token,action:args?.action,args:args?.args ?? {}}]
  };
  const room = /^(omok|hex|ttt|portfolio|poker)_/.exec(action)?.[1];
  const [name,params] = room
    ? ['booth_'+room,{action:action.slice(room.length+1),args:args ?? {},token}]
    : calls[action] ?? ['booth_api',{action,args:args ?? {},token}];
  const {data,error} = await client.rpc(name,params);
  if (error) {
    if (room && error.code === 'PGRST202') {
      throw new Error(room === 'portfolio'
        ? '운영자가 포트폴리오 SQL(portfolio.sql)을 적용하면 사용할 수 있어요.'
        : `운영자가 ${{hex:'헥스 SQL(hex.sql)',ttt:'최신 SQL(snacks.sql)',poker:'포커 SQL(poker.sql)'}[room] ?? '오목 SQL'}을 적용하면 온라인 대전을 사용할 수 있어요.`);
    }
    if (calls[action] && error.code === 'PGRST202') {
      throw new Error(`운영자가 최신 SQL(${action === 'erase' ? 'snacks.sql' : 'rewards.sql'})을 적용하면 사용할 수 있어요.`);
    }
    console.error('Supabase 요청 실패', action, error.code);
    throw new Error('서버 요청에 실패했습니다. 연결 또는 SQL 설정을 확인해 주세요.');
  }
  if (data?.error) throw Object.assign(new Error(data.error),{expired:data.expired,unavailable:data.unavailable});
  return data;
}

export function watchRoom(id, refresh) {
  const channel = client.channel('booth-room-' + id)
    .on('postgres_changes',{event:'UPDATE',schema:'public',table:'booth_room_events',filter:'id=eq.'+id},refresh)
    .subscribe(status => { if (status === 'SUBSCRIBED') refresh(); });
  return () => { void client.removeChannel(channel); };
}
