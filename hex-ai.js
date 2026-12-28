// 헥스 AI (파랑 = 2). 양쪽이 변까지 잇는 데 몇 칸이 남았는지 세어, 나는 짧아지고 상대는 길어지는 칸을 고릅니다.
const SLIP = .28; // 가끔 두 번째~여섯 번째로 좋은 칸에 둡니다. 그래서 이길 수 있습니다.
const NEAR = [[-1,0],[-1,1],[0,1],[1,0],[1,-1],[0,-1]];
// 다리: 사이 두 칸이 모두 비어 있으면 이미 이어진 것이나 마찬가지인 자리
const BRIDGES = NEAR.map(([r,c],i) => {
  const [r2,c2] = NEAR[(i+1)%6];
  return [r+r2,c+c2,[r,c],[r2,c2]];
});

// side가 두 변을 잇는 데 더 필요한 돌 수. bridge가 참이면 다리를 이어진 것으로 봅니다.
export function hexDistance(board,size,side,bridge) {
  const at = (r,c) => r >= 0 && r < size && c >= 0 && c < size ? r*size+c : -1;
  const cost = index => board[index] === side ? 0 : board[index] === 0 ? 1 : Infinity;
  const depth = index => side === 1 ? Math.floor(index/size) : index%size; // 출발 변에서 몇 줄째인지
  const cell = (line,k) => side === 1 ? at(line,k) : at(k,line);
  // 변에서 두 번째 줄에 있어도 변 쪽 두 칸이 비었으면 변에 닿은 셈입니다.
  const edgeBridge = (index,edge) => {
    const k = side === 1 ? index%size : Math.floor(index/size);
    const other = edge === 0 ? k+1 : k-1;
    return [k,other].every(q => { const i = cell(edge,q); return i >= 0 && board[i] === 0; });
  };
  const best = Array(size*size).fill(Infinity), buckets = [[]];
  const push = (index,value) => {
    if (value < best[index]) { best[index] = value; (buckets[value] ??= []).push(index); }
  };
  for (let k = 0; k < size; k++) {
    push(cell(0,k),cost(cell(0,k)));
    if (bridge && edgeBridge(cell(1,k),0)) push(cell(1,k),cost(cell(1,k)));
  }
  for (let value = 0; value < buckets.length; value++) {
    for (const index of buckets[value] ?? []) {
      if (best[index] !== value) continue;
      if (depth(index) === size-1 || (bridge && depth(index) === size-2 && edgeBridge(index,size-1))) return value;
      const r = Math.floor(index/size), c = index%size;
      for (const [dr,dc] of NEAR) { const next = at(r+dr,c+dc); if (next >= 0) push(next,value+cost(next)); }
      if (bridge) for (const [dr,dc,a,b] of BRIDGES) {
        const next = at(r+dr,c+dc);
        if (next >= 0 && board[at(r+a[0],c+a[1])] === 0 && board[at(r+b[0],c+b[1])] === 0) push(next,value+cost(next));
      }
    }
  }
  return size*size;
}

export function hexMove(board,size,side,slip = SLIP) {
  const rival = 3-side, middle = (size-1)/2;
  const moves = board.flatMap((stone,index) => {
    if (stone) return [];
    const next = [...board];
    next[index] = side;
    const mine = hexDistance(next,size,side,false);
    if (mine === 0) return [{index,score:Infinity}];
    const score = 10*(hexDistance(next,size,rival,true) - hexDistance(next,size,side,true))
      + 3*(hexDistance(next,size,rival,false) - mine)
      - .1*(Math.abs(Math.floor(index/size)-middle) + Math.abs(index%size-middle)) + Math.random()*.05;
    return [{index,score}];
  }).sort((a,b) => b.score-a.score);
  const sure = moves[0].score === Infinity || hexDistance(board,size,rival,false) <= 2;
  if (!sure && moves.length > 6 && Math.random() < slip) return moves[1+Math.floor(Math.random()*5)].index;
  return moves[0].index;
}

// 첫 돌이 가운데 가까이 있으면 스왑해서 가져옵니다.
export function wantsSwap(board,size) {
  const index = board.indexOf(1), middle = (size-1)/2;
  const r = Math.floor(index/size), c = index%size;
  return Math.abs(r-middle) <= 2 && Math.abs(c-middle) <= 2 && Math.abs(r+c-2*middle) <= 2;
}
