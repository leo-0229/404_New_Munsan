// 오목 · 헥스 · 틱택토가 함께 쓰는 대결 화면: AI 대결, 한 컴퓨터 2인, 온라인(빠른 매칭 · 방 코드)
const THINK = 450; // AI가 두기 전 잠깐 멈추는 시간(ms)

// game: {
//   name          서버 함수 이름 (booth_<name>)
//   first()       첫 상태 {board,turn:1,winner:0}
//   play(s,i)     돌을 둔 다음 상태 (못 두면 null)      swap(s) 헥스 스왑
//   ai(s)         AI(2번)가 둔 다음 상태
//   buildBoard(panel,{move,swap})  판을 그리고 render(state)를 돌려줍니다.
//   intro(panel,start)             처음 화면
//   counts(state) 끝난 판을 이수로 칠지
//   ended(state)  오프라인 한 판이 끝났을 때, quit(state) 두던 판을 그만뒀을 때 (선택)
//   guide(panel,start)             있으면 가이드 버튼을 보입니다.
// }
export function boardRoom({body,signal,api,watchRoom,currentUser,report,complete},game) {
  const {name,counts = () => true} = game;
  body.innerHTML = `<div class="omok-layout"><div class="stack omok-lobby">
    ${game.guide ? '<button type="button" data-guide>가이드</button>' : ''}
    <button type="button" data-ai>AI 대결</button><button type="button" data-local>한 컴퓨터 2인</button>
    <fieldset class="lobby-online"><legend>온라인</legend><button type="button" data-quick>빠른 매칭</button><button type="button" data-create>방 만들기</button>
    <form><label>방 코드<input name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><button>참가</button></form></fieldset>
    </div><div data-play class="stack omok-play"></div></div>`;
  const panel = body.querySelector('[data-play]');
  const lobby = body.querySelector('.omok-lobby');
  const controls = [...lobby.querySelectorAll('button')];
  const control = id => lobby.querySelector(`[data-${id}]`);
  const form = lobby.querySelector('form');
  let generation = 0, cleanup = () => {}, leavingRoom;

  // 지금 고른 방식을 표시합니다.
  function choose(id) {
    for (const item of controls) item.setAttribute('aria-pressed',String(item === control(id)));
    form.querySelector('button').removeAttribute('aria-pressed');
  }
  function reset() {
    generation++;
    leavingRoom = cleanup() ?? leavingRoom;
    cleanup = () => {};
    panel.replaceChildren();
    return leavingRoom;
  }
  signal.addEventListener('abort',reset,{once:true});

  const start = mode => mode === 'guide' ? guide() : offline(mode);
  function intro() { reset(); choose('none'); game.intro(panel,start); }
  function guide() { reset(); choose('guide'); game.guide(panel,start); }

  function offline(mode) {
    reset();
    choose(mode);
    let state = {...game.first(),mode}, timer = 0;
    const mine = () => mode !== 'ai' || state.turn === 1;
    function put(next) {
      if (!next) return;
      state = {...next,mode};
      if (!state.turn) game.ended?.(state);
      render(state);
      if (!state.turn) { if (counts(state)) complete(); }
      else if (mode === 'ai' && state.turn === 2) timer = setTimeout(() => put(game.ai(state)),THINK);
    }
    const render = game.buildBoard(panel,{
      move:index => { if (mine()) put(game.play(state,index)); },
      swap:() => { if (mine()) put(game.swap(state)); }
    });
    const again = document.createElement('button');
    again.type = 'button';
    again.textContent = '다시 하기';
    again.onclick = () => offline(mode);
    panel.append(again);
    cleanup = () => {
      clearTimeout(timer);
      if (state.turn && state.board.some(Boolean)) game.quit?.(state);
    };
    render(state);
  }

  async function enter(action,args = {}) {
    const leaving = reset();
    const version = generation;
    const actor = currentUser();
    choose(action);
    panel.textContent = action === 'quick' ? '상대 찾는 중…' : '연결 중…';
    for (const item of controls) item.disabled = true;
    let room;
    try {
      await leaving;
      if (version !== generation) return;
      room = await api(`${name}_${action}`,args,actor);
    } catch (error) {
      if (version === generation) panel.textContent = error.message;
      return;
    } finally {
      for (const item of controls) item.disabled = false;
    }
    const id = room.id;
    const leave = () => api(name+'_leave',{id},actor).catch(() => {});
    if (version !== generation) { leave(); return; }
    if (room.board.length !== game.first().board.length) {
      leave();
      panel.textContent = '운영자가 최신 SQL(snacks.sql)을 실행하면 온라인 대전을 할 수 있어요.';
      return;
    }
    let moving = false;
    async function act(what,extra) {
      if (moving || room.closed || !room.ready || room.turn !== room.side) return;
      moving = true;
      try {
        sync(await api(`${name}_${what}`,{id,revision:room.revision,...extra},actor));
      } catch (error) {
        if (version === generation) { report(error.message); void refresh(); }
      } finally { moving = false; }
    }
    const render = game.buildBoard(panel,{
      move:index => { if (room.board[index] === 0) void act('move',{position:index+1}); },
      swap:() => { void act('swap',{}); }
    });
    const exit = document.createElement('button');
    exit.type = 'button';
    exit.textContent = '방 나가기';
    exit.onclick = () => { intro(); control('quick').focus(); };
    panel.append(exit);

    const finish = () => { if (room.ready && !room.turn && counts(room)) complete(); };
    function sync(next) {
      if (version !== generation || next.revision <= room.revision) return;
      room = next;
      render(room);
      finish();
    }
    async function refresh() {
      try {
        sync(await api(name+'_get',{id},actor));
      } catch (error) {
        if (version !== generation) return;
        if (error.unavailable) { reset(); choose('none'); panel.textContent = error.message; }
        else report(error.message);
      }
    }
    render(room);
    finish();
    const stopWatch = watchRoom(id,refresh);
    const timer = setInterval(refresh,3000);
    cleanup = () => { stopWatch(); clearInterval(timer); return leave(); };
    void refresh();
  }

  if (game.guide) control('guide').onclick = guide;
  control('ai').onclick = () => offline('ai');
  control('local').onclick = () => offline('local');
  control('quick').onclick = () => { void enter('quick'); };
  control('create').onclick = () => { void enter('create'); };
  form.onsubmit = event => {
    event.preventDefault();
    void enter('join',{code:new FormData(form).get('code')});
  };
  intro();
}

// 상태 문구 앞부분: '빠른 매칭 · 나 흑 · '
export const roomNote = ({code,mode,side},label) =>
  code ? `${mode === 'quick' ? '빠른 매칭' : '방 ' + code} · 나 ${label(side)} · ` : '';
