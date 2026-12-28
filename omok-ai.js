// 오목 AI: 한 수 앞만 보고, 내 공격과 상대 방어 점수를 더해 가장 좋은 빈칸을 고릅니다.
const SIZE = 15;
const DIRECTIONS = [[0,1],[1,0],[1,1],[1,-1]];
const WOBBLE = .25; // 점수를 이만큼 흔들어 매번 똑같이 두지 않고 가끔 빈틈도 보입니다.

// 이 방향으로 이었을 때의 길이와 양 끝이 열려 있는지로 점수를 매깁니다.
function lineScore(length,open) {
  if (length >= 5) return 1000000;
  if (!open) return 0;
  if (length === 4) return open === 2 ? 60000 : 9000;
  if (length === 3) return open === 2 ? 7000 : 500;
  if (length === 2) return open === 2 ? 400 : 60;
  return open === 2 ? 30 : 5;
}
const at = (board,row,col) => row < 0 || row >= SIZE || col < 0 || col >= SIZE ? -1 : board[row*SIZE+col];

export function cellScore(board,index,side) {
  const row = Math.floor(index/SIZE), col = index%SIZE;
  let total = 0;
  for (const [dr,dc] of DIRECTIONS) {
    let length = 1, open = 0, jump = 0;
    for (const sign of [-1,1]) {
      let r = row+sign*dr, c = col+sign*dc;
      while (at(board,r,c) === side) { length++; r += sign*dr; c += sign*dc; }
      if (at(board,r,c) !== 0) continue;
      open++;
      // 한 칸 띄고 이어진 돌(● ●●)도 셉니다.
      let gap = 0;
      r += sign*dr; c += sign*dc;
      while (at(board,r,c) === side) { gap++; r += sign*dr; c += sign*dc; }
      jump = Math.max(jump,gap);
    }
    const jumped = jump && length < 5 ? (length+jump >= 4 ? 8500 : lineScore(length+jump,open)*.7) : 0;
    total += Math.max(lineScore(length,open),jumped);
  }
  return total;
}

export function omokMove(board,side) {
  const other = 3-side;
  let best = -1, choice = -1;
  for (let index = 0; index < board.length; index++) {
    if (board[index]) continue;
    const row = Math.floor(index/SIZE), col = index%SIZE;
    let near = false;
    for (let dr = -2; dr <= 2 && !near; dr++) for (let dc = -2; dc <= 2; dc++) {
      if (at(board,row+dr,col+dc) > 0) { near = true; break; }
    }
    if (!near) continue;
    const attack = cellScore(board,index,side), defend = cellScore(board,index,other);
    let value;
    if (attack >= 1000000) value = 1e9;            // 바로 이기는 수
    else if (defend >= 1000000) value = 1e8;       // 바로 지는 것을 막는 수
    else value = (attack*1.1+defend)*(1+Math.random()*WOBBLE);
    if (value > best) { best = value; choice = index; }
  }
  return choice >= 0 ? choice : 112; // 빈 판이면 가운데
}
