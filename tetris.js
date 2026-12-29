// 블록 드롭: 가로줄을 채워 블록을 지우는 낙하 퍼즐 (programming/block-drop을 부스 모달용으로 옮김)
export const TETRIS_GOAL = 5;

const COLUMNS = 10;
const ROWS = 18;
const CELL = 40;
const CLEAR_TIME = 380; // 줄이 사라지는 효과 시간(ms)
const SHAPES = [
  {color:'#64d5ee',cells:[[0,0],[1,0],[2,0],[3,0]]},
  {color:'#ffca6a',cells:[[0,0],[1,0],[0,1],[1,1]]},
  {color:'#ba9dff',cells:[[0,1],[1,0],[1,1],[2,1]]},
  {color:'#ff8d77',cells:[[0,0],[0,1],[1,1],[2,1]]},
  {color:'#88a5ff',cells:[[0,1],[1,1],[2,1],[2,0]]},
  {color:'#ed87bd',cells:[[0,0],[1,0],[1,1],[2,1]]},
  {color:'#bded76',cells:[[0,0],[0,1],[1,1]]},
  {color:'#76e1bd',cells:[[0,0],[2,0],[0,1],[1,1],[2,1]]}
];
const KEYS = new Map([['ArrowLeft','left'],['ArrowRight','right'],['ArrowUp','rotate'],['ArrowDown','down'],['Space','drop']]);
const REPEATABLE = new Set(['left','right','down']);

function dimensions(cells) {
  return {width:Math.max(...cells.map(([x]) => x))+1,height:Math.max(...cells.map(([,y]) => y))+1};
}

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function tetris({body,save,signal,complete}) {
  body.innerHTML = `<div class="tetris-layout">
    <div class="tetris-play">
      <div class="tetris-well">
        <canvas width="400" height="720" tabindex="0" aria-label="블록 드롭 게임판"></canvas>
        <div class="tetris-overlay"><strong role="status" data-title>게임 시작</strong><p data-note>방향키 · 아래 버튼</p><button class="blue" data-play>시작하기</button></div>
      </div>
      <div class="tetris-touch" aria-label="게임 조작">
        <button data-action="left" aria-label="왼쪽 이동" disabled>←</button>
        <button data-action="right" aria-label="오른쪽 이동" disabled>→</button>
        <button data-action="rotate" aria-label="회전" disabled>↻</button>
        <button data-action="down" aria-label="한 칸 아래로" disabled>↓</button>
        <button data-action="drop" aria-label="즉시 낙하" disabled>⇊</button>
      </div>
    </div>
    <aside class="stack tetris-side">
      <dl class="tetris-stats">
        <div><dt>점수</dt><dd data-stat="score">0</dd></div>
        <div><dt>지운 줄</dt><dd data-stat="lines">0</dd></div>
        <div><dt>레벨</dt><dd data-stat="level">1</dd></div>
      </dl>
      <div><p class="muted">다음 블록</p><canvas class="tetris-next" width="160" height="160" aria-label="다음 블록 미리보기"></canvas></div>
      <button data-pause disabled>일시정지</button>
      <p class="muted tetris-keys">← → 이동 · ↑ 회전<br>↓ 내리기 · Space 즉시 낙하<br>P 일시정지</p>
    </aside>
  </div>`;
  const canvas = body.querySelector('.tetris-well canvas');
  const board = canvas.getContext('2d');
  const preview = body.querySelector('.tetris-next').getContext('2d');
  const overlay = body.querySelector('.tetris-overlay');
  const playButton = body.querySelector('[data-play]');
  const pauseButton = body.querySelector('[data-pause]');
  const touchButtons = body.querySelectorAll('[data-action]');
  const stat = name => body.querySelector(`[data-stat="${name}"]`);

  const emptyRow = () => Array(COLUMNS).fill(null);
  let grid = Array.from({length:ROWS},emptyRow);
  let bag = [],current,upcoming,mode = 'ready',score = 0,lines = 0,level = 1,nextFall = 0,frame = 0;
  let clearing = null, sparks = [], popup = null, lastTick = 0; // 줄 지우기 효과

  function takeShape() {
    if (!bag.length) {
      bag = [...SHAPES];
      for (let i = bag.length-1; i > 0; i--) {
        const j = Math.floor(Math.random()*(i+1));
        [bag[i],bag[j]] = [bag[j],bag[i]];
      }
    }
    return bag.pop();
  }
  function fits(cells,x,y) {
    return cells.every(([dx,dy]) => {
      const col = x+dx, row = y+dy;
      return col >= 0 && col < COLUMNS && row >= 0 && row < ROWS && !grid[row][col];
    });
  }
  function spawn() {
    const shape = upcoming;
    upcoming = takeShape();
    current = {...shape,x:Math.floor((COLUMNS-dimensions(shape.cells).width)/2),y:0};
    if (!fits(current.cells,current.x,current.y)) {
      current = null;
      setMode('over');
      const result = `${lines}줄 · ${score.toLocaleString('ko-KR')}점`;
      if (score > 0) void save('tetris',score).then(saved => {
        if (saved?.place && mode === 'over') body.querySelector('[data-note]').textContent = `${result} · 내 순위 ${saved.place}위`;
      });
      if (lines >= TETRIS_GOAL) complete();
    }
    drawPreview();
  }
  function updateStats() {
    for (const [name,value] of Object.entries({score,lines,level})) stat(name).textContent = value.toLocaleString('ko-KR');
  }
  function lock() {
    for (const [x,y] of current.cells) grid[current.y+y][current.x+x] = current.color;
    const full = grid.flatMap((row,y) => row.every(Boolean) ? [y] : []);
    if (!full.length) { spawn(); scheduleFall(); return; }
    // 꽉 찬 줄은 효과를 보여 준 뒤에 지웁니다. 그동안은 움직일 블록이 없습니다.
    current = null;
    const now = performance.now();
    clearing = {rows:full,start:now,until:now+(calm() ? 120 : CLEAR_TIME)};
    if (calm()) return;
    popup = {text:full.length > 1 ? `${full.length}줄!` : '1줄',y:(full[0]+full.length/2)*CELL,start:now};
    for (const y of full) for (let x = 0; x < COLUMNS; x++) for (let i = 0; i < 3; i++) {
      sparks.push({x:(x+.5)*CELL,y:(y+.5)*CELL,vx:(Math.random()-.5)*420,vy:-Math.random()*320,life:1,color:grid[y][x]});
    }
  }
  function finishClear() {
    const {rows} = clearing;
    clearing = null;
    const cleared = rows.length;
    grid = [...Array.from({length:cleared},emptyRow),...grid.filter((_,y) => !rows.includes(y))];
    score += cleared*cleared*100*level;
    lines += cleared;
    level = 1+Math.floor(lines/8);
    updateStats();
    if (lines >= TETRIS_GOAL && lines-cleared < TETRIS_GOAL) complete({playing:true});
    spawn();
    scheduleFall();
  }
  function move(dx,dy) {
    if (!fits(current.cells,current.x+dx,current.y+dy)) return false;
    current.x += dx;
    current.y += dy;
    return true;
  }
  function rotate() {
    const {cells,x,y} = current;
    const {height,width} = dimensions(cells);
    if (cells.length === 4 && width === 2 && height === 2) return;
    const rotated = cells.map(([col,row]) => [height-1-row,col]);
    for (const [dx,dy] of [[0,0],[-1,0],[1,0],[-2,0],[2,0],[0,-1],[-1,-1],[1,-1]]) {
      if (fits(rotated,x+dx,y+dy)) {
        Object.assign(current,{cells:rotated,x:x+dx,y:y+dy});
        return;
      }
    }
  }
  function landingY() {
    let y = current.y;
    while (fits(current.cells,current.x,y+1)) y++;
    return y;
  }
  function act(action) {
    if (mode !== 'playing' || !current) return;
    if (action === 'left') move(-1,0);
    else if (action === 'right') move(1,0);
    else if (action === 'rotate') rotate();
    else if (action === 'down') {
      if (move(0,1)) { score++; updateStats(); scheduleFall(); }
      else lock();
    } else if (action === 'drop') {
      const y = landingY();
      score += 2*(y-current.y);
      current.y = y;
      lock();
    }
    drawBoard();
  }

  function tile(context,x,y,size,color,ghost = false) {
    const gap = size*.075;
    const side = size-gap*2;
    context.beginPath();
    context.roundRect(x+gap,y+gap,side,side,size*.13);
    if (ghost) {
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.globalAlpha = .45;
      context.stroke();
      context.globalAlpha = 1;
      return;
    }
    context.fillStyle = color;
    context.fill();
    context.fillStyle = '#ffffff55';
    context.fillRect(x+gap*2,y+gap*2,size-gap*4,size*.06);
    context.fillStyle = '#00000033';
    context.fillRect(x+gap*2,y+size-gap*2,size-gap*4,size*.055);
  }
  function drawBoard() {
    board.fillStyle = '#111219';
    board.fillRect(0,0,canvas.width,canvas.height);
    board.beginPath();
    board.strokeStyle = '#242631';
    board.lineWidth = 1;
    for (let x = 1; x < COLUMNS; x++) { board.moveTo(x*CELL+.5,0); board.lineTo(x*CELL+.5,ROWS*CELL); }
    for (let y = 1; y < ROWS; y++) { board.moveTo(0,y*CELL+.5); board.lineTo(COLUMNS*CELL,y*CELL+.5); }
    board.stroke();
    const now = performance.now();
    const gone = clearing ? Math.min(1,(now-clearing.start)/(clearing.until-clearing.start)) : 0;
    grid.forEach((row,y) => row.forEach((color,x) => {
      if (!color) return;
      if (!clearing?.rows.includes(y)) { tile(board,x*CELL,y*CELL,CELL,color); return; }
      // 하얗게 번쩍인 뒤 가운데부터 바깥으로 사라집니다.
      const order = Math.abs(x-(COLUMNS-1)/2)/(COLUMNS/2);
      const size = CELL*Math.max(0,Math.min(1,(1-gone)*2-(1-order)*.9));
      if (size > 1) tile(board,x*CELL+(CELL-size)/2,y*CELL+(CELL-size)/2,size,gone < .35 ? '#ffffff' : color);
    }));
    drawEffects(now);
    if (!current) return;
    const landing = landingY();
    for (const [x,y] of current.cells) tile(board,(current.x+x)*CELL,(landing+y)*CELL,CELL,current.color,true);
    for (const [x,y] of current.cells) tile(board,(current.x+x)*CELL,(current.y+y)*CELL,CELL,current.color);
  }
  function drawEffects(now) {
    for (const spark of sparks) {
      board.globalAlpha = Math.max(0,spark.life);
      board.fillStyle = spark.color;
      board.fillRect(spark.x-4,spark.y-4,8,8);
    }
    if (popup) {
      const age = (now-popup.start)/850;
      if (age >= 1) popup = null;
      else {
        board.globalAlpha = Math.min(1,(1-age)*2);
        board.fillStyle = '#ffda58';
        board.font = `900 ${54+age*22}px "Noto Sans KR",sans-serif`;
        board.textAlign = 'center';
        board.textBaseline = 'middle';
        board.fillText(popup.text,canvas.width/2,Math.max(50,popup.y-age*70));
      }
    }
    board.globalAlpha = 1;
  }
  function drawPreview() {
    preview.fillStyle = '#111219';
    preview.fillRect(0,0,preview.canvas.width,preview.canvas.height);
    if (!upcoming) return;
    const size = 30;
    const {width,height} = dimensions(upcoming.cells);
    const left = (preview.canvas.width-width*size)/2;
    const top = (preview.canvas.height-height*size)/2;
    for (const [x,y] of upcoming.cells) tile(preview,left+x*size,top+y*size,size,upcoming.color);
  }

  function scheduleFall() {
    nextFall = performance.now()+Math.max(105,900*.82**(level-1));
  }
  function setMode(next) {
    mode = next;
    if (mode !== 'playing') stopRepeat();
    overlay.hidden = mode === 'playing';
    pauseButton.disabled = mode === 'ready' || mode === 'over';
    pauseButton.textContent = mode === 'paused' ? '계속하기' : '일시정지';
    for (const control of touchButtons) control.disabled = mode !== 'playing';
    if (mode === 'paused' || mode === 'over') {
      body.querySelector('[data-title]').textContent = mode === 'paused' ? '일시정지' : '게임 종료';
      body.querySelector('[data-note]').textContent = mode === 'paused'
        ? ''
        : `${lines}줄 · ${score.toLocaleString('ko-KR')}점`;
      playButton.textContent = mode === 'paused' ? '계속하기' : '다시 시작';
      playButton.focus({preventScroll:true});
    }
  }
  function start() {
    grid = Array.from({length:ROWS},emptyRow);
    bag = [];
    clearing = popup = null;
    sparks = [];
    upcoming = takeShape();
    score = 0; lines = 0; level = 1;
    updateStats();
    setMode('playing');
    spawn();
    scheduleFall();
    drawBoard();
    canvas.focus({preventScroll:true});
  }
  function togglePause() {
    if (mode === 'playing') setMode('paused');
    else if (mode === 'paused') { setMode('playing'); scheduleFall(); canvas.focus({preventScroll:true}); }
  }
  function tick(time) {
    const dt = Math.min(.05,(time-lastTick)/1000);
    lastTick = time;
    if (mode === 'playing' && current && time >= nextFall) {
      if (!move(0,1)) lock();
      scheduleFall();
      drawBoard();
    }
    if (mode === 'playing' && (clearing || sparks.length || popup)) {
      for (const spark of sparks) {
        spark.vy += 900*dt;
        spark.x += spark.vx*dt;
        spark.y += spark.vy*dt;
        spark.life -= dt*1.6;
      }
      sparks = sparks.filter(spark => spark.life > 0);
      if (clearing && performance.now() >= clearing.until) finishClear();
      drawBoard();
    }
    frame = requestAnimationFrame(tick);
  }

  document.addEventListener('keydown',event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'KeyP') {
      if (!event.repeat) togglePause();
      return;
    }
    const action = KEYS.get(event.code);
    if (mode !== 'playing' || !action) return;
    if (event.code === 'Space' && event.target.closest?.('button,input')) return;
    event.preventDefault();
    if (event.repeat && (action === 'rotate' || action === 'drop')) return;
    act(action);
  },{signal}); // 게임판 밖을 눌러 초점이 빠져도 듣도록 document에 답니다.
  playButton.onclick = () => { if (mode === 'paused') togglePause(); else start(); };
  pauseButton.onclick = togglePause;

  // 화면 버튼: 이동/내리기는 길게 누르면 반복합니다.
  let repeatTimer,repeatPointer,repeatedButton;
  function stopRepeat() {
    clearTimeout(repeatTimer);
    repeatPointer = undefined;
  }
  for (const control of touchButtons) {
    const action = control.dataset.action;
    control.addEventListener('click',event => {
      const repeated = event.detail > 0 && repeatedButton === control;
      repeatedButton = undefined;
      if (!repeated) act(action);
    });
    if (!REPEATABLE.has(action)) continue;
    control.addEventListener('pointerdown',event => {
      if (!event.isPrimary || event.button !== 0 || mode !== 'playing') return;
      stopRepeat();
      repeatedButton = undefined;
      repeatPointer = event.pointerId;
      control.setPointerCapture(event.pointerId);
      const repeat = () => {
        repeatedButton = control;
        act(action);
        if (mode === 'playing') repeatTimer = setTimeout(repeat,70);
      };
      repeatTimer = setTimeout(repeat,260);
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) {
      control.addEventListener(name,event => { if (event.pointerId === repeatPointer) stopRepeat(); });
    }
  }
  const onHide = () => { if (document.hidden && mode === 'playing') setMode('paused'); };
  document.addEventListener('visibilitychange',onHide);
  window.addEventListener('blur',stopRepeat);
  signal.addEventListener('abort',() => {
    cancelAnimationFrame(frame);
    if ((mode === 'playing' || mode === 'paused') && score > 0) void save('tetris',score); // 도중에 나가도 점수는 남깁니다.
    stopRepeat();
    document.removeEventListener('visibilitychange',onHide);
    window.removeEventListener('blur',stopRepeat);
  },{once:true});

  updateStats();
  drawBoard();
  drawPreview();
  frame = requestAnimationFrame(tick);
}
