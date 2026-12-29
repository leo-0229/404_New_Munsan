// 온라인 텍사스 홀덤. 홈 화면의 ▶를 다섯 번 누르면 열립니다. 규칙과 카드는 서버(poker.sql)가 맡고 여기서는 보여 주기만 합니다.
import {button,element} from './ui.js';

const POLL = 1500;
const RANKS = ['2','3','4','5','6','7','8','9','10','J','Q','K','A'];
const SUITS = ['♠','♥','♦','♣'];
const SUIT_NAMES = ['스페이드','하트','다이아몬드','클로버'];
const PHASES = {wait:'시작 전',preflop:'프리플랍',flop:'플랍',turn:'턴',river:'리버',done:'판 끝'};

function cardNode(card) {
  if (card == null) { const back = element('span','','holdem-card back'); back.setAttribute('aria-label','뒤집힌 카드'); return back; }
  const suit = card % 4;
  const node = element('span',null,'holdem-card' + (suit === 1 || suit === 2 ? ' red' : ''));
  node.append(element('b',RANKS[card >> 2]),element('i',SUITS[suit]));
  node.setAttribute('role','img');
  node.setAttribute('aria-label',`${SUIT_NAMES[suit]} ${RANKS[card >> 2]}`);
  return node;
}

function rules() {
  const box = element('details',null,'holdem-rules');
  box.append(element('summary','하는 법 · 족보'));
  const list = element('ul');
  for (const line of [
    '내 카드 2장과 가운데 카드 5장, 모두 7장 중 가장 좋은 5장으로 겨뤄요.',
    '체크: 칩을 안 내고 넘기기 · 콜: 앞사람만큼 내기 · 레이즈: 더 올리기 · 폴드: 이번 판 포기',
    '매 판 두 사람이 1개, 2개를 먼저 내요(블라인드). 내 차례는 30초예요.',
    '센 순서: 스트레이트 플러시 > 포카드 > 풀하우스 > 플러시 > 스트레이트 > 트리플 > 투페어 > 원페어 > 하이카드',
    '칩은 이 게임에서만 쓰는 숫자예요. 간식이나 랭킹과는 상관없어요.'
  ]) list.append(element('li',line));
  box.append(list);
  return box;
}

export function pokerRoom({body,signal,api,actor,report}) {
  let room, timer = 0, version = 0, busy = false, shownKey = '', turnEnds = 0;
  const root = element('div',null,'holdem');
  body.append(root);
  const call = (action,args = {}) => api('poker_' + action,args,actor);
  const leaveSeat = () => { if (room) { const id = room.id; room = undefined; return call('leave',{id}).catch(() => {}); } };
  signal.addEventListener('abort',() => { version++; clearTimeout(timer); clearInterval(clock); void leaveSeat(); },{once:true});
  const clock = setInterval(() => {
    const left = root.querySelector('[data-left]');
    if (left) left.textContent = `${Math.max(0,Math.ceil((turnEnds - Date.now())/1000))}초`;
  },500);

  // ---- 방 목록 ----
  async function lobby(message) {
    const now = ++version;
    clearTimeout(timer);
    room = undefined;
    shownKey = '';
    const form = element('form',null,'holdem-create');
    form.innerHTML = '<label>시작 칩<input name="chips" type="number" inputmode="numeric" min="10" max="1000" step="1" value="20" required></label><button class="blue">방 만들기</button>';
    form.onsubmit = event => { event.preventDefault(); void enter('create',{chips:Number(form.chips.value)}); };
    const rooms = element('div','불러오는 중…','holdem-rooms');
    root.replaceChildren(element('p','모두 공개 방이에요. 2명부터 6명까지 같이 해요.','muted'),form,element('h3','열린 방'),rooms,rules());
    if (message) report(message);
    let before;
    const load = async () => {
      try {
        const data = await call('list');
        if (now !== version) return;
        // 새로 고친 뒤에도 앉아 있던 자리로 돌아갑니다.
        if (data.mine && before === undefined) { void enter('join',{id:data.mine}); return; }
        const key = JSON.stringify(data.rooms);
        if (key !== before) {
          before = key;
          rooms.replaceChildren(...data.rooms.map(item => {
            const row = element('div',null,'holdem-room');
            const join = button(item.players >= 6 ? '꽉 참' : '들어가기',() => { void enter('join',{id:item.id}); },'small');
            join.disabled = item.players >= 6;
            row.append(element('strong',`${item.no}번 방`),element('span',`${item.players}/6명 · 시작 칩 ${item.start_chips}개 · ${item.going ? '게임 중' : '기다리는 중'}`),join);
            return row;
          }));
          if (!data.rooms.length) rooms.textContent = '아직 열린 방이 없어요. 첫 방을 만들어 보세요!';
        }
      } catch (error) {
        if (now !== version) return;
        before = 'error';
        rooms.replaceChildren(element('p',error.message,'error'));
      }
      timer = setTimeout(load,POLL*2);
    };
    await load();
  }

  async function enter(action,args) {
    if (busy) return;
    busy = true;
    const now = ++version;
    clearTimeout(timer);
    try {
      const next = await call(action,args);
      busy = false;
      // 기다리는 사이 창을 닫았으면 자리도 비웁니다.
      if (now !== version) { void call('leave',{id:next.id}).catch(() => {}); return; }
      root.replaceChildren();
      room = undefined;
      draw(next);
      poll(now);
    } catch (error) {
      busy = false;
      if (now === version) await lobby(error.message);
    }
  }

  // ---- 방 안 ----
  function poll(now) {
    timer = setTimeout(async () => {
      try {
        const next = await call('get',{id:room.id});
        if (now === version) draw(next);
      } catch (error) {
        if (now !== version) return;
        if (error.unavailable) { await lobby(error.message); return; }
      }
      if (now === version) poll(now);
    },POLL);
  }
  async function send(action,args = {}) {
    if (busy) return;
    busy = true;
    const now = version;
    for (const control of root.querySelectorAll('.holdem-actions button,.holdem-actions input')) control.disabled = true;
    try {
      const next = await call(action,{id:room.id,...args});
      if (now === version) draw(next);
    } catch (error) {
      if (now !== version) return;
      if (error.unavailable) { await lobby(error.message); return; }
      report(error.message);
      shownKey = '';
      draw(room);
    } finally { busy = false; }
  }

  function draw(next) {
    if (room && next.revision < room.revision) return;
    room = next;
    turnEnds = Date.now() + next.left*1000;
    const key = `${next.id}:${next.revision}`;
    if (key === shownKey) return;
    shownKey = key;
    const typed = Number(root.querySelector('.holdem-raise input')?.value) || 0; // 누가 들어와도 쓰던 숫자는 남깁니다.
    const me = next.seats.find(seat => seat.seat === next.you);
    const going = !['wait','done'].includes(next.phase);
    const mineNow = going && next.turn === next.you;

    const head = element('div',null,'holdem-head');
    const exit = button('방 나가기',async () => { version++; clearTimeout(timer); await leaveSeat(); if (!signal.aborted) await lobby(); },'small');
    head.append(element('strong',`${next.no}번 방`),element('span',next.hand_no ? `${next.hand_no}번째 판 · ${PHASES[next.phase]}` : PHASES[next.phase]),exit);

    const table = element('div',null,'holdem-table');
    // 내 자리가 늘 맨 아래 가운데에 오도록 돌려서 놓습니다.
    for (const seat of next.seats) {
      const place = (seat.seat - (next.you ?? 1) + 6) % 6;
      const box = element('div',null,`holdem-seat place-${place}` + (seat.seat === next.turn ? ' turn' : '') + (seat.folded || !seat.playing ? ' out' : '') + (seat.won ? ' won' : ''));
      const cards = element('div',null,'holdem-hand');
      if (seat.cards.length) cards.append(...seat.cards.map(cardNode));
      else if (seat.playing && !seat.folded && going) cards.append(cardNode(),cardNode());
      const name = element('div',null,'holdem-name');
      name.append(element('span',seat.avatar || '🙂'),element('b',seat.seat === next.you ? '나' : seat.name));
      if (seat.seat === next.dealer && next.hand_no) { const mark = element('em','D'); mark.title = '딜러'; name.append(mark); }
      box.append(cards,name,element('span',`칩 ${seat.chips}`,'holdem-chips'));
      const note = seat.won ? `+${seat.won}` + (seat.hand ? ` · ${seat.hand}` : '')
        : seat.hand || (seat.playing ? seat.last : next.phase === 'wait' ? '' : '다음 판부터');
      box.append(element('small',note,'holdem-note'));
      if (seat.bet) box.append(element('span',String(seat.bet),'holdem-bet'));
      if (seat.seat === next.turn) { const left = element('span',`${next.left}초`,'holdem-left'); left.dataset.left = ''; box.append(left); }
      table.append(box);
    }
    const middle = element('div',null,'holdem-middle');
    const board = element('div',null,'holdem-board');
    for (let index = 0; index < 5; index++) board.append(next.board[index] == null ? element('span','','holdem-card empty') : cardNode(next.board[index]));
    middle.append(board,element('b',next.pot ? `판돈 ${next.pot}` : ''));
    table.append(middle);

    const actions = element('div',null,'holdem-actions');
    const status = element('p',null,'holdem-status');
    status.setAttribute('role','status');
    if (!me) status.textContent = '연결을 확인하는 중…';
    else if (mineNow) {
      const owe = Math.min(me.chips,Math.max(0,next.high - me.bet));
      const act = (move,to) => send('act',{move,to,revision:next.revision});
      const all = me.bet + me.chips;
      status.textContent = '내 차례!';
      actions.append(button('폴드',() => act('fold')),button(owe ? (owe === me.chips ? `올인 ${owe}` : `콜 ${owe}`) : '체크',() => act('call'),'blue'));
      if (next.can_raise && all > next.high) {
        const low = Math.min(all,next.min_to);
        const form = element('form',null,'holdem-raise');
        const amount = document.createElement('input');
        Object.assign(amount,{type:'number',min:low,max:all,step:1,value:Math.min(all,Math.max(low,typed)),required:true,inputMode:'numeric'});
        amount.setAttribute('aria-label','이번 바퀴에 낼 칩 합계');
        const raise = element('button',next.high ? '레이즈' : '베팅');
        form.append(amount,element('span','개까지'),raise);
        form.onsubmit = event => { event.preventDefault(); void act('raise',Number(amount.value)); };
        if (low < all) actions.append(form);
        actions.append(button(`올인 ${me.chips}`,() => act('raise',all)));
      }
    } else if (going) {
      const turn = next.seats.find(seat => seat.seat === next.turn);
      status.textContent = !me.playing ? '이번 판이 끝나면 같이 해요.' : me.folded ? '폴드했어요. 다음 판을 기다려요.' : `${turn?.name ?? '상대'}님 차례`;
    } else {
      const winners = next.seats.filter(seat => seat.won);
      const ready = next.seats.filter(seat => seat.chips > 0).length;
      status.textContent = winners.length ? winners.map(seat => `${seat.seat === next.you ? '내가' : seat.name + '님이'} ${seat.won}개를 가져갔어요!`).join(' ')
        : ready < 2 ? '다른 사람을 기다리는 중…' : '시작할 수 있어요!';
      if (!me.chips) actions.append(button(`칩 ${next.start_chips}개 다시 받기`,() => send('rebuy'),'blue'));
      else if (ready >= 2) actions.append(button(next.hand_no ? '다음 판' : '시작',() => send('start'),'blue'));
      else if (next.phase === 'done') status.textContent += ' 다른 사람을 기다리는 중…';
    }
    if (me && !me.chips && going && !me.playing) actions.append(button(`칩 ${next.start_chips}개 다시 받기`,() => send('rebuy'),'blue'));
    const opened = root.querySelector('.holdem-rules')?.open;
    const help = rules();
    help.open = Boolean(opened);
    root.replaceChildren(head,table,status,actions,help);
  }

  void lobby();
}
