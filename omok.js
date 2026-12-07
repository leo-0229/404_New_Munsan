const SIZE = 15;
const SQUARES = SIZE * SIZE;
const COLUMNS = 'ABCDEFGHIJKLMNO';
const color = side => side === 1 ? '흑' : '백';
const directions = [[0,1],[1,0],[1,1],[1,-1]];

export function playOmok(state,index) {
  const {board,turn} = state;
  if (!turn || board[index] !== 0) return null;
  const next = [...board];
  next[index] = turn;
  const row = Math.floor(index/SIZE);
  const col = index%SIZE;
  const win = directions.some(([dr,dc]) => {
    let length = 1;
    for (const sign of [-1,1]) {
      let r = row+sign*dr, c = col+sign*dc;
      while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && next[r*SIZE+c] === turn) {
        length++;
        r += sign*dr;
        c += sign*dc;
      }
    }
    return length >= 5;
  });
  return {board:next,turn:win || !next.includes(0) ? 0 : 3-turn,winner:win ? turn : 0,last:index+1};
}

export function omok({body,signal,api,watchRoom,currentUser,report,complete}) {
  body.innerHTML = '<div class="omok-layout"><div class="stack omok-lobby"><p>가로·세로·대각선으로 돌 다섯 개 이상을 먼저 이으면 승리합니다.</p><button class="blue" data-quick>빠른 매칭</button><button data-local>한 PC에서 2인 대전</button><button data-create>방 코드 만들기</button><form><label>방 코드<input name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><button>코드로 참가</button></form></div><div data-play class="stack omok-play"></div></div>';
  const panel = body.querySelector('[data-play]');
  const lobby = body.querySelector('.omok-lobby');
  const quick = lobby.querySelector('[data-quick]');
  const local = lobby.querySelector('[data-local]');
  const create = lobby.querySelector('[data-create]');
  const form = lobby.querySelector('form');
  let generation = 0;
  let cleanup = () => {};
  let leavingRoom;
  const startMessage = '빠른 매칭은 먼저 기다리고 있는 상대에게 연결합니다.';
  panel.textContent = startMessage;
  function reset() {
    generation++;
    leavingRoom = cleanup() ?? leavingRoom;
    cleanup = () => {};
    panel.replaceChildren();
    return leavingRoom;
  }
  signal.addEventListener('abort',reset,{once:true});

  function buildBoard(onMove) {
    const status = document.createElement('p');
    status.setAttribute('role','status');
    const grid = document.createElement('div');
    grid.className = 'omok-board';
    grid.setAttribute('aria-label','15줄 오목판');
    const cells = Array.from({length:SQUARES},(_,index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.tabIndex = index === 112 ? 0 : -1;
      cell.onclick = () => onMove(index);
      if ((Math.floor(index/SIZE)+index%SIZE)%2) cell.classList.add('alternate');
      if ([48,56,112,168,176].includes(index)) cell.classList.add('star-point');
      return cell;
    });
    grid.append(...cells);
    grid.addEventListener('keydown',event => {
      const index = cells.indexOf(event.target);
      const movement = {ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
      if (index < 0 || !movement) return;
      event.preventDefault();
      const [dr,dc] = movement;
      const row = Math.max(0,Math.min(14,Math.floor(index/SIZE)+dr));
      const col = Math.max(0,Math.min(14,index%SIZE+dc));
      cells[row*SIZE+col].focus();
    });
    let selected = cells[112];
    grid.addEventListener('focusin',event => {
      if (!cells.includes(event.target)) return;
      selected.tabIndex = -1;
      selected = event.target;
      selected.tabIndex = 0;
    });
    panel.replaceChildren(status,grid);
    return state => {
      const {board,turn,winner,last,code,side,ready,closed,mode} = state;
      const waiting = code && !ready;
      const note = code
        ? `${mode === 'quick' ? '빠른 매칭' : '방 ' + code} · 내 돌 ${color(side)} · `
        : '한 PC 대전 · ';
      const phase = closed ? '대전이 종료됐어요.'
        : waiting ? '상대를 기다리고 있어요.'
        : turn ? `${color(turn)} 차례` : winner ? `${color(winner)} 승리!` : '무승부';
      status.textContent = note + phase;
      grid.hidden = Boolean(waiting);
      const playable = !closed && !waiting && turn && (!code || turn === side);
      for (const [index,cell] of cells.entries()) {
        const stone = board[index];
        cell.dataset.stone = stone;
        cell.toggleAttribute('data-last',last === index+1);
        cell.setAttribute('aria-disabled',String(!playable || stone !== 0));
        cell.setAttribute('aria-label',`${COLUMNS[index%SIZE]}${1+Math.floor(index/SIZE)} ${stone ? color(stone)+'돌' : '빈 칸'}`);
      }
    };
  }

  local.onclick = () => {
    reset();
    let state = {board:Array(SQUARES).fill(0),turn:1,winner:0};
    const render = buildBoard(index => {
      const next = playOmok(state,index);
      if (!next) return;
      state = next;
      render(state);
      if (!state.turn) complete();
    });
    render(state);
  };

  async function enter(action,args = {}) {
    const leaving = reset();
    const version = generation;
    const actor = currentUser();
    panel.textContent = action === 'quick' ? '빠른 매칭을 시작하는 중…' : '온라인 방에 연결하는 중…';
    for (const control of [quick,local,create,form.querySelector('button')]) control.disabled = true;
    let room;
    try {
      await leaving;
      if (version !== generation) return;
      room = await api('omok_'+action,args,actor);
    } catch (error) {
      if (version === generation) panel.textContent = error.message;
      return;
    } finally {
      for (const control of [quick,local,create,form.querySelector('button')]) control.disabled = false;
    }
    const id = room.id;
    const leave = () => api('omok_leave',{id},actor).catch(() => {});
    if (version !== generation) { leave(); return; }
    let moving = false;
    const render = buildBoard(async index => {
      if (moving || room.closed || !room.ready || room.turn !== room.side || room.board[index] !== 0) return;
      moving = true;
      try {
        sync(await api('omok_move',{id,position:index+1,revision:room.revision},actor));
      } catch (error) {
        if (version === generation) { report(error.message); void refresh(); }
      } finally { moving = false; }
    });
    const exit = document.createElement('button');
    exit.textContent = '방 나가기';
    exit.onclick = () => { reset(); panel.textContent = startMessage; quick.focus(); };
    panel.append(exit);

    function sync(next) {
      if (version !== generation || next.revision <= room.revision) return;
      room = next;
      render(room);
      if (room.ready && !room.turn) complete();
    }
    async function refresh() {
      try {
        sync(await api('omok_get',{id},actor));
      } catch (error) {
        if (version !== generation) return;
        if (error.unavailable) { reset(); panel.textContent = error.message; }
        else report(error.message);
      }
    }
    render(room);
    if (room.ready && !room.turn) complete();
    const stopWatch = watchRoom(id,refresh);
    const timer = setInterval(refresh,3000);
    cleanup = () => { stopWatch(); clearInterval(timer); return leave(); };
    void refresh();
  }

  quick.onclick = () => { void enter('quick'); };
  create.onclick = () => { void enter('create'); };
  form.onsubmit = event => {
    event.preventDefault();
    void enter('join',{code:new FormData(form).get('code')});
  };
}
