import {boardRoom,roomNote} from './board-room.js';
import {omokMove} from './omok-ai.js';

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

function buildBoard(panel,{move}) {
  const status = document.createElement('p');
  status.setAttribute('role','status');
  const grid = document.createElement('div');
  grid.className = 'omok-board';
  grid.setAttribute('aria-label','15줄 오목판');
  const cells = Array.from({length:SQUARES},(_,index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.tabIndex = index === 112 ? 0 : -1;
    cell.onclick = () => move(index);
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
    const versus = mode === 'ai';
    const waiting = code && !ready;
    const note = roomNote(state,color);
    const phase = closed && turn ? '대전이 종료됐어요.'
      : waiting ? '상대 기다리는 중…'
      : versus ? (turn === 1 ? '내 차례 (흑)' : turn ? 'AI 차례 (백)' : winner === 1 ? '승리!' : winner ? 'AI 승' : '무승부')
      : turn ? `${color(turn)} 차례` : winner ? `${color(winner)} 승리!` : '무승부';
    status.textContent = note + phase;
    grid.hidden = Boolean(waiting);
    const playable = !closed && !waiting && turn && (!code || turn === side) && !(versus && turn === 2);
    for (const [index,cell] of cells.entries()) {
      const stone = board[index];
      cell.dataset.stone = stone;
      cell.toggleAttribute('data-last',last === index+1);
      cell.setAttribute('aria-disabled',String(!playable || stone !== 0));
      cell.setAttribute('aria-label',`${COLUMNS[index%SIZE]}${1+Math.floor(index/SIZE)} ${stone ? color(stone)+'돌' : '빈 칸'}`);
    }
  };
}

export function omok(context) {
  boardRoom(context,{
    name:'omok',
    first:() => ({board:Array(SQUARES).fill(0),turn:1,winner:0}),
    play:playOmok,
    ai:state => playOmok(state,omokMove(state.board,2)),
    buildBoard,
    intro:panel => {
      const goal = document.createElement('p');
      goal.className = 'big-line';
      goal.textContent = '다섯 개를 먼저 이으면 승리';
      panel.append(goal);
    }
  });
}
