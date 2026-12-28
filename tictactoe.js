// 틱택토: AI를 한 번 이기면 체험 완료. AI는 가끔 실수해서 이길 수 있습니다.
import {button,element} from './ui.js';

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const MISTAKE = .3;   // AI가 가장 좋은 수 대신 아무 데나 두는 확률
const THINK = 420;    // AI가 두기 전 잠깐 멈추는 시간(ms)
const MARKS = ['','✕','○'];

export function winLine(board) {
  return LINES.find(([a,b,c]) => board[a] && board[a] === board[b] && board[a] === board[c]) ?? null;
}
const free = board => board.flatMap((mark,index) => mark ? [] : [index]);

// side 차례일 때 side에게 가장 좋은 수. 점수: 이김 1, 비김 0, 짐 -1 (빨리 이길수록 조금 더 높음)
export function solve(board,side) {
  if (winLine(board)) return {score:-1};
  const open = free(board);
  if (!open.length) return {score:0};
  let best = {score:-Infinity,index:-1};
  for (const index of open) {
    const next = [...board];
    next[index] = side;
    const score = -solve(next,3-side).score*.9;
    if (score > best.score) best = {score,index};
  }
  return best;
}
function aiMove(board) {
  const open = free(board);
  if (Math.random() < MISTAKE) return open[Math.floor(Math.random()*open.length)];
  return solve(board,2).index;
}

export function tictactoe({body,signal,complete}) {
  let mode = 'ai', board, turn, timer = 0;
  const score = {ai:[0,0,0],local:[0,0,0]}; // 무승부, ✕ 승, ○ 승
  const root = element('div',null,'stack ttt');
  const tabs = element('div',null,'row ttt-tabs');
  for (const [id,label] of [['ai','AI 대결'],['local','2인']]) {
    const tab = button(label,() => { mode = id; restart(); });
    tab.dataset.mode = id;
    tabs.append(tab);
  }
  const tally = element('div',null,'ttt-score');
  const status = element('p',null,'big-line');
  status.setAttribute('role','status');
  const grid = element('div',null,'ttt-board');
  const cells = Array.from({length:9},(_,index) => {
    const cell = button('',() => play(index));
    grid.append(cell);
    return cell;
  });
  const again = button('다시 하기',restart,'blue');
  root.append(tabs,tally,status,grid,again);
  body.replaceChildren(root);

  function render() {
    const line = winLine(board);
    const names = mode === 'ai' ? ['무','나','AI'] : ['무','✕','○'];
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.dataset.mode === mode));
    tally.replaceChildren(...[1,0,2].map(side => {
      const box = element('span');
      box.append(element('small',names[side]),element('b',score[mode][side]));
      return box;
    }));
    cells.forEach((cell,index) => {
      cell.textContent = MARKS[board[index]];
      cell.dataset.mark = board[index];
      cell.classList.toggle('win',Boolean(line?.includes(index)));
      cell.setAttribute('aria-label',`${Math.floor(index/3)+1}줄 ${index%3+1}칸 ${MARKS[board[index]] || '빈 칸'}`);
      cell.setAttribute('aria-disabled',String(!turn || Boolean(board[index]) || (mode === 'ai' && turn === 2)));
    });
    if (line) {
      const winner = board[line[0]];
      status.textContent = mode === 'ai' ? (winner === 1 ? '승리!' : 'AI 승') : `${MARKS[winner]} 승리!`;
    } else status.textContent = !turn ? '무승부' : mode === 'ai' ? (turn === 1 ? '내 차례 ✕' : 'AI 차례 ○') : `${MARKS[turn]} 차례`;
  }
  function put(index) {
    board[index] = turn;
    const won = winLine(board);
    if (won || !free(board).length) {
      const winner = won ? turn : 0;
      turn = 0;
      score[mode][winner]++;
      render();
      if (mode === 'ai' && winner === 1) complete();
      return;
    }
    turn = 3-turn;
    render();
  }
  function play(index) {
    if (!turn || board[index] || (mode === 'ai' && turn === 2)) return;
    put(index);
    if (mode === 'ai' && turn === 2) timer = setTimeout(() => put(aiMove(board)),THINK);
  }
  function restart() {
    clearTimeout(timer);
    board = Array(9).fill(0);
    turn = 1;
    render();
  }
  signal.addEventListener('abort',() => clearTimeout(timer),{once:true});
  restart();
  cells[4].focus({preventScroll:true});
}
