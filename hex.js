// 1:1 헥스: 빨강은 위↔아래, 파랑은 왼쪽↔오른쪽 변을 자기 돌로 먼저 이으면 승리합니다.
// 진행 방식(빠른 매칭 · 한 PC 2인 · 방 코드)은 오목과 같습니다.
const SIZE = 9; // 바꾸면 supabase/snacks.sql과 hex.sql의 판 크기도 같이 바꿔야 합니다.
const CELLS = SIZE * SIZE;
const CENTER = 40;
const COLUMNS = 'ABCDEFGHI';
const NEIGHBORS = [[-1,0],[-1,1],[0,-1],[0,1],[1,-1],[1,0]];
const color = side => side === 1 ? '빨강' : '파랑';
const goal = side => side === 1 ? '위↔아래' : '왼쪽↔오른쪽';
const SVG = 'http://www.w3.org/2000/svg';

// 한 변에서 출발해 반대 변까지 이어진 돌들을 찾습니다. 이어지지 않았으면 빈 배열.
export function hexPath(board,side) {
  const starts = [], ends = new Set();
  for (let i = 0; i < SIZE; i++) {
    starts.push(side === 1 ? i : i*SIZE);
    ends.add(side === 1 ? (SIZE-1)*SIZE+i : i*SIZE+SIZE-1);
  }
  const search = (from,within) => {
    const seen = new Set(from.filter(index => board[index] === side && (!within || within.has(index))));
    const queue = [...seen];
    while (queue.length) {
      const index = queue.shift();
      const row = Math.floor(index/SIZE), col = index%SIZE;
      for (const [dr,dc] of NEIGHBORS) {
        const r = row+dr, c = col+dc, next = r*SIZE+c;
        if (r < 0 || r >= SIZE || c < 0 || c >= SIZE || seen.has(next) || board[next] !== side) continue;
        if (within && !within.has(next)) continue;
        seen.add(next);
        queue.push(next);
      }
    }
    return seen;
  };
  const forward = search(starts);
  if (![...ends].some(index => forward.has(index))) return [];
  return [...search([...ends],forward)];
}

export function playHex(state,index) {
  const {board,turn} = state;
  if (!turn || board[index] !== 0) return null;
  const next = [...board];
  next[index] = turn;
  const win = hexPath(next,turn).length > 0;
  return {board:next,turn:win ? 0 : 3-turn,winner:win ? turn : 0,last:index+1};
}

// 스왑 규칙: 빨강이 첫 돌을 둔 직후 파랑은 착수 대신 '스왑'을 고를 수 있습니다.
// 빨강 돌은 대각선 대칭 자리(행↔열)의 파랑 돌로 바뀌고 빨강 차례가 됩니다.
export function canSwap({board,turn}) {
  return turn === 2 && board.filter(stone => stone !== 0).length === 1 && board.includes(1);
}
export function swapHex(state) {
  if (!canSwap(state)) return null;
  const index = state.board.indexOf(1);
  const mirror = (index%SIZE)*SIZE + Math.floor(index/SIZE);
  const board = Array(CELLS).fill(0);
  board[mirror] = 2;
  return {board,turn:1,winner:0,last:mirror+1,swapped:true};
}

export function hex({body,signal,api,watchRoom,currentUser,report,complete}) {
  body.innerHTML = '<div class="omok-layout"><div class="stack omok-lobby"><button data-guide>가이드</button><button class="blue" data-quick>빠른 매칭</button><button data-local>2인 (한 PC)</button><button data-create>방 만들기</button><form><label>방 코드<input name="code" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><button>참가</button></form></div><div data-play class="stack omok-play"></div></div>';
  const panel = body.querySelector('[data-play]');
  const lobby = body.querySelector('.omok-lobby');
  const quick = lobby.querySelector('[data-quick]');
  const local = lobby.querySelector('[data-local]');
  const create = lobby.querySelector('[data-create]');
  const form = lobby.querySelector('form');
  let generation = 0;
  let cleanup = () => {};
  let leavingRoom;
  const guideButton = lobby.querySelector('[data-guide]');
  function reset() {
    generation++;
    leavingRoom = cleanup() ?? leavingRoom;
    cleanup = () => {};
    panel.replaceChildren();
    return leavingRoom;
  }
  signal.addEventListener('abort',reset,{once:true});

  function buildBoard(onMove,onSwap) {
    const status = document.createElement('p');
    status.setAttribute('role','status');
    // 꼭짓점이 위로 향한 육각형. r: 반지름, w: 폭
    const r = 20, w = Math.sqrt(3)*r, pad = 14;
    const width = pad*2 + w*(SIZE + (SIZE-1)/2);
    const height = pad*2 + r*2 + 1.5*r*(SIZE-1);
    const center = index => {
      const row = Math.floor(index/SIZE), col = index%SIZE;
      return [pad + w/2 + col*w + row*w/2, pad + r + row*1.5*r];
    };
    const svg = document.createElementNS(SVG,'svg');
    svg.setAttribute('viewBox',`0 0 ${width.toFixed(1)} ${height.toFixed(1)}`);
    svg.setAttribute('class','hex-board');
    svg.setAttribute('role','group');
    svg.setAttribute('aria-label',`${SIZE}×${SIZE} 헥스판`);
    // 변 표시: 위·아래 빨강, 왼쪽·오른쪽 파랑
    const edge = (points,side) => {
      const line = document.createElementNS(SVG,'polyline');
      line.setAttribute('points',points.map(([x,y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
      line.setAttribute('class','hex-edge');
      line.dataset.side = side;
      svg.append(line);
    };
    const top = [], bottom = [], left = [], right = [];
    for (let i = 0; i < SIZE; i++) {
      let [x,y] = center(i);
      top.push([x-w/2,y-r/2],[x,y-r],[x+w/2,y-r/2]);
      [x,y] = center((SIZE-1)*SIZE+i);
      bottom.push([x-w/2,y+r/2],[x,y+r],[x+w/2,y+r/2]);
      [x,y] = center(i*SIZE);
      left.push([x,y-r],[x-w/2,y-r/2],[x-w/2,y+r/2],[x,y+r]);
      [x,y] = center(i*SIZE+SIZE-1);
      right.push([x,y-r],[x+w/2,y-r/2],[x+w/2,y+r/2],[x,y+r]);
    }
    edge(top,1); edge(bottom,1); edge(left,2); edge(right,2);

    const shape = [[0,-r],[w/2,-r/2],[w/2,r/2],[0,r],[-w/2,r/2],[-w/2,-r/2]];
    const cells = Array.from({length:CELLS},(_,index) => {
      const [x,y] = center(index);
      const cell = document.createElementNS(SVG,'polygon');
      cell.setAttribute('points',shape.map(([dx,dy]) => `${(x+dx).toFixed(1)},${(y+dy).toFixed(1)}`).join(' '));
      cell.setAttribute('class','hex-cell');
      cell.setAttribute('role','button');
      cell.setAttribute('tabindex',index === CENTER ? '0' : '-1');
      cell.addEventListener('click',() => onMove(index));
      svg.append(cell);
      return cell;
    });
    const mark = document.createElementNS(SVG,'circle');
    mark.setAttribute('r',String(r*.28));
    mark.setAttribute('class','hex-last');
    mark.style.display = 'none';
    svg.append(mark);

    svg.addEventListener('keydown',event => {
      const index = cells.indexOf(event.target);
      if (index < 0) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onMove(index);
        return;
      }
      const movement = {ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]}[event.key];
      if (!movement) return;
      event.preventDefault();
      const [dr,dc] = movement;
      const row = Math.max(0,Math.min(SIZE-1,Math.floor(index/SIZE)+dr));
      const col = Math.max(0,Math.min(SIZE-1,index%SIZE+dc));
      cells[row*SIZE+col].focus();
    });
    let selected = cells[CENTER];
    svg.addEventListener('focusin',event => {
      if (!cells.includes(event.target)) return;
      selected.setAttribute('tabindex','-1');
      selected = event.target;
      selected.setAttribute('tabindex','0');
    });
    const legend = document.createElement('p');
    legend.className = 'hex-legend';
    legend.innerHTML = '<span data-side="1">빨강 · 위↔아래</span><span data-side="2">파랑 · 왼쪽↔오른쪽</span>';
    const swap = document.createElement('button');
    swap.type = 'button';
    swap.className = 'blue';
    swap.textContent = '스왑 (빨강 첫 돌 가져오기)';
    swap.hidden = true;
    swap.onclick = () => onSwap();
    panel.replaceChildren(status,svg,legend,swap);

    return state => {
      const {board,turn,winner,last,code,side,ready,closed,mode} = state;
      const waiting = code && !ready;
      const note = code
        ? `${mode === 'quick' ? '빠른 매칭' : '방 ' + code} · 나 ${color(side)}(${goal(side)}) · `
        : '';
      const phase = closed ? '대전이 종료됐어요.'
        : waiting ? '상대 기다리는 중…'
        : canSwap(state) ? '파랑 차례 · 두기 / 스왑'
        : turn ? `${color(turn)} 차례` + (state.swapped || (board.filter(Boolean).length === 1 && board.includes(2)) ? ' · 스왑됨' : '') : winner ? `${color(winner)} 승리!` : '대전 종료';
      status.textContent = note + phase;
      svg.style.display = waiting ? 'none' : '';
      legend.hidden = Boolean(waiting);
      const playable = !closed && !waiting && turn && (!code || turn === side);
      swap.hidden = !(playable && canSwap(state));
      const path = new Set(winner ? hexPath(board,winner) : []);
      for (const [index,cell] of cells.entries()) {
        const stone = board[index];
        cell.dataset.stone = stone;
        cell.toggleAttribute('data-win',path.has(index));
        cell.setAttribute('aria-disabled',String(!playable || stone !== 0));
        cell.setAttribute('aria-label',`${COLUMNS[index%SIZE]}${1+Math.floor(index/SIZE)} ${stone ? color(stone)+'돌' : '빈 칸'}`);
      }
      if (last) {
        const [x,y] = center(last-1);
        mark.setAttribute('cx',x.toFixed(1));
        mark.setAttribute('cy',y.toFixed(1));
        mark.style.display = '';
      } else mark.style.display = 'none';
    };
  }

  // 가이드: 진짜 판 위에 네 장면을 차례로 보여 줍니다.
  function guide(step = 0) {
    reset();
    const at = (row,col) => row*SIZE+col;
    const place = (red,blue = []) => {
      const board = Array(CELLS).fill(0);
      for (const index of red) board[index] = 1;
      for (const index of blue) board[index] = 2;
      return board;
    };
    const path = [at(0,5),at(1,5),at(2,4),at(3,4),at(4,3),at(5,3),at(6,3),at(7,2),at(8,2)];
    const wall = [at(1,3),at(3,2),at(3,5),at(5,2),at(5,4),at(6,1),at(7,3),at(2,6)];
    const first = at(2,5);
    const scenes = [
      ['내 색 두 변 잇기','빨강 위↔아래 · 파랑 왼쪽↔오른쪽',{board:place([]),turn:1}],
      ['한 칸 = 6방향','맞닿으면 연결',{board:place([at(4,4),...NEIGHBORS.map(([r,c]) => at(4+r,4+c))]),turn:2,last:at(4,4)+1}],
      ['먼저 이으면 승리','무승부 없음',{board:place(path,wall),turn:0,winner:1}],
      ['스왑: 빨강 첫 돌','파랑이 가져올 수 있음 · 딱 한 번',{board:place([first]),turn:2,last:first+1}],
      ['스왑 뒤','대각선 맞은편 · 파랑 돌로 바뀜',swapHex({board:place([first]),turn:2})]
    ];
    const [big,small,state] = scenes[step];
    const render = buildBoard(() => {},() => {});
    render(state);
    for (const node of panel.querySelectorAll('[role=status],.hex-legend,.blue')) node.remove();
    for (const cell of panel.querySelectorAll('.hex-cell')) {
      cell.setAttribute('aria-disabled','true');
      cell.setAttribute('tabindex','-1');
    }
    const head = document.createElement('div');
    head.className = 'hex-guide';
    head.setAttribute('role','status');
    head.innerHTML = `<small>${step+1} / ${scenes.length}</small><strong>${big}</strong><span>${small}</span>`;
    const row = document.createElement('div');
    row.className = 'row';
    const back = document.createElement('button');
    back.textContent = '← 이전';
    back.disabled = step === 0;
    back.onclick = () => guide(step-1);
    const next = document.createElement('button');
    next.className = 'blue';
    const final = step === scenes.length-1;
    next.textContent = final ? '2인 시작' : '다음 →';
    next.onclick = () => final ? local.onclick() : guide(step+1);
    row.append(back,next);
    panel.prepend(head);
    panel.append(row);
    if (step) next.focus({preventScroll:true});
  }
  guideButton.onclick = () => guide();

  local.onclick = () => {
    reset();
    let state = {board:Array(CELLS).fill(0),turn:1,winner:0};
    const render = buildBoard(index => {
      const next = playHex(state,index);
      if (!next) return;
      state = next;
      render(state);
      if (!state.turn) complete();
    },() => {
      const next = swapHex(state);
      if (!next) return;
      state = next;
      render(state);
    });
    render(state);
  };

  async function enter(action,args = {}) {
    const leaving = reset();
    const version = generation;
    const actor = currentUser();
    panel.textContent = action === 'quick' ? '상대 찾는 중…' : '연결 중…';
    for (const control of [guideButton,quick,local,create,form.querySelector('button')]) control.disabled = true;
    let room;
    try {
      await leaving;
      if (version !== generation) return;
      room = await api('hex_'+action,args,actor);
    } catch (error) {
      if (version === generation) panel.textContent = error.message;
      return;
    } finally {
      for (const control of [guideButton,quick,local,create,form.querySelector('button')]) control.disabled = false;
    }
    const id = room.id;
    if (version === generation && room.board.length !== CELLS) {
      void api('hex_leave',{id},actor).catch(() => {});
      panel.textContent = '운영자가 최신 SQL(snacks.sql)을 실행하면 온라인 대전을 할 수 있어요.';
      return;
    }
    const leave = () => api('hex_leave',{id},actor).catch(() => {});
    if (version !== generation) { leave(); return; }
    let moving = false;
    const render = buildBoard(async index => {
      if (moving || room.closed || !room.ready || room.turn !== room.side || room.board[index] !== 0) return;
      moving = true;
      try {
        sync(await api('hex_move',{id,position:index+1,revision:room.revision},actor));
      } catch (error) {
        if (version === generation) { report(error.message); void refresh(); }
      } finally { moving = false; }
    },async () => {
      if (moving || room.closed || !room.ready || room.side !== 2 || !canSwap(room)) return;
      moving = true;
      try {
        sync(await api('hex_swap',{id,revision:room.revision},actor));
      } catch (error) {
        if (version === generation) { report(error.message); void refresh(); }
      } finally { moving = false; }
    });
    const exit = document.createElement('button');
    exit.textContent = '방 나가기';
    exit.onclick = () => { guide(); quick.focus(); };
    panel.append(exit);

    function sync(next) {
      if (version !== generation || next.revision <= room.revision) return;
      room = next;
      render(room);
      if (room.ready && !room.turn) complete();
    }
    async function refresh() {
      try {
        sync(await api('hex_get',{id},actor));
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
  guide();
}
