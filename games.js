import {typing,TYPING_PASS} from './typing.js';
import {flight,FLIGHT_GOAL} from './flight.js';
import {stats,POKER_GOAL} from './statistics.js';
import {quiz,QUIZ_TOTAL,QUIZ_PASS} from './ai-quiz.js';
import {tetris,TETRIS_GOAL} from './tetris.js';
import {binary,BINARY_PASS} from './binary.js';
import {ten,TEN_PASS} from './ten.js';
import {tictactoe} from './tictactoe.js';
import {omok} from './omok.js';
import {hex} from './hex.js';
import {portfolio} from './portfolio.js';

// [id, 아이콘, 이름, 완료 조건 숫자, 숫자 설명(키워드), 색]
export const games = [
  ['typing','⌨','타자 연습',`${TYPING_PASS}%`,'정확도 · 한 쪽','#e8e9ff'],
  ['quiz','AI','AI 용어 퀴즈',`${QUIZ_PASS}/${QUIZ_TOTAL}`,'정답','#e4f4de'],
  ['portfolio','▣','문정동 포트폴리오','★','별점','#fff6d6'],
  ['flight','▲','플래피 비행',`${FLIGHT_GOAL}개`,'통과','#fff0bd'],
  ['ten','10','10초 맞추기',`±${TEN_PASS/1000}초`,'오차','#ffe9f3'],
  ['tictactoe','✕','틱택토','1승','AI · 온라인','#ffeadb'],
  ['stats','∑','통계 시뮬레이션',`${POKER_GOAL.toLocaleString('ko-KR')}패`,'포커 · 주사위 · 로또','#f1e6ff'],
  ['omok','◐','오목','1판','AI · 2인 · 온라인','#dcf1ef'],
  ['tetris','▦','블록 드롭',`${TETRIS_GOAL}줄`,'지우기','#e1ecff'],
  ['hex','⬢','헥스','1판','AI · 2인 · 온라인','#ffe3e0'],
  ['binary','01','비트 러시',`${BINARY_PASS}점`,'이진수 변환','#e0f5ff']
];

const implementations = {typing,quiz,portfolio,flight,ten,tictactoe,stats,omok,tetris,hex,binary};
export function launchGame(id,context) {
  implementations[id](context);
}
