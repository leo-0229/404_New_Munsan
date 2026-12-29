// 틱택토: AI나 온라인 상대를 한 번 이기면 체험 완료. AI는 가끔 실수해서 이길 수 있습니다.
import {boardRoom,roomNote} from './board-room.js';
import {button,element} from './ui.js';

const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
const MISTAKE = .3;   // AI가 가장 좋은 수 대신 아무 데나 두는 확률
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

export function playTicTacToe({board,turn},index) {
  if (!turn || board[index] !== 0) return null;
  const next = [...board];
  next[index] = turn;
  const winner = winLine(next) ? turn : 0;
  return {board:next,turn:winner || !free(next).length ? 0 : 3-turn,winner,last:index+1};
}

// AI를 연달아 이긴 수. 도장을 찍고 다시 들어와도 이어지고, 비기거나 지거나 두던 판을 그만두면 0이 됩니다.
let streak = {token:null,count:0};

export function tictactoe(context) {
  const token = context.currentUser()?.token ?? null;
  if (streak.token !== token) streak = {token,count:0};
  const score = {ai:[0,0,0],local:[0,0,0]}; // 무승부, ✕ 승, ○ 승

  function buildBoard(panel,{move}) {
    const root = element('div',null,'stack ttt');
    const tally = element('div',null,'ttt-score');
    const status = element('p',null,'big-line');
    status.setAttribute('role','status');
    const grid = element('div',null,'ttt-board');
    const cells = Array.from({length:9},(_,index) => {
      const cell = button('',() => move(index));
      grid.append(cell);
      return cell;
    });
    root.append(tally,status,grid);
    panel.replaceChildren(root);

    return state => {
      const {board,turn,winner,code,side,ready,closed,mode} = state;
      const versus = mode === 'ai', waiting = code && !ready;
      const line = winLine(board);
      const names = versus ? ['무','나','AI'] : ['무','✕','○'];
      if (score[mode]) {
        if (!turn) score[mode][winner]++; // 한 판이 끝날 때 한 번만 그려집니다.
        tally.replaceChildren(...[1,0,2].map(who => {
          const box = element('span');
          box.append(element('small',names[who]),element('b',score[mode][who]));
          return box;
        }));
        if (versus) {
          const run = element('span',null,'streak');
          run.append(element('small','연승'),element('b',streak.count));
          tally.append(run);
        }
      }
      const mine = versus ? 1 : side;
      status.textContent = roomNote(state,who => MARKS[who]) + (closed && turn ? '대전이 종료됐어요.'
        : waiting ? '상대 기다리는 중…'
        : versus || code ? (turn ? (turn === mine ? '내 차례' : versus ? 'AI 차례' : '상대 차례') : !winner ? '무승부' : winner === mine ? '승리!' : versus ? 'AI 승' : '상대 승')
        : turn ? `${MARKS[turn]} 차례` : winner ? `${MARKS[winner]} 승리!` : '무승부');
      grid.hidden = Boolean(waiting);
      const playable = !closed && !waiting && turn && (!(versus || code) || turn === mine);
      cells.forEach((cell,index) => {
        cell.textContent = MARKS[board[index]];
        cell.dataset.mark = board[index];
        cell.classList.toggle('win',Boolean(line?.includes(index)));
        cell.setAttribute('aria-label',`${Math.floor(index/3)+1}줄 ${index%3+1}칸 ${MARKS[board[index]] || '빈 칸'}`);
        cell.setAttribute('aria-disabled',String(!playable || Boolean(board[index])));
      });
    };
  }

  boardRoom(context,{
    name:'ttt',
    first:() => ({board:Array(9).fill(0),turn:1,winner:0}),
    play:playTicTacToe,
    ai:state => playTicTacToe(state,aiMove(state.board)),
    buildBoard,
    intro:(_,start) => start('ai'),
    ended:({mode,winner}) => {
      if (mode !== 'ai') return;
      streak.count = winner === 1 ? streak.count+1 : 0;
      if (streak.count) void context.save('tictactoe',streak.count);
    },
    quit:({mode}) => { if (mode === 'ai') streak.count = 0; },
    // 한 컴퓨터 2인은 연습용이고, AI나 온라인 상대를 이기면 이수입니다.
    counts:({mode,winner,side}) => mode !== 'local' && winner === (mode === 'ai' ? 1 : side)
  });
}
