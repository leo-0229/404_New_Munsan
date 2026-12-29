import {element} from './ui.js';
import {banner,confetti} from './fx.js';

export const POKER_GOAL = 1000;
export const DICE_GOAL = 200;
const POKER_DURATION = 5000;
const format = number => number.toLocaleString('ko-KR');
// 아주 작은 확률은 0%로 보이지 않게 유효 숫자 두 자리로 보여 줍니다.
const percent = rate => (rate * 100).toLocaleString('ko-KR',rate > 0 && rate < .00001
  ? {maximumSignificantDigits:2} : {maximumFractionDigits:3}) + '%';
const pokerOdds = [
  ['하이 카드',1302540],['원 페어',1098240],['투 페어',123552],['트리플',54912],
  ['스트레이트',10200],['플러시',5108],['풀하우스',3744],['포카드',624],['스트레이트 플러시',36],['로얄 스트레이트 플러시',4]
];
const ROYAL = 9;
const ROYAL_ODDS = 4/2598960;
const ROYAL_TIME = [3000,10000]; // 로얄이 나올 때까지 걸리는 시간(ms). 많이 뽑아야 할수록 오래 걸립니다.

const chartCache = new WeakMap();

function buildChart(container,title,rows,observedLabel,theoryLabel) {
  const figure = element('figure',null,'stats-chart');
  figure.append(element('figcaption',title));
  const legend = element('p',null,'chart-legend');
  if (observedLabel) legend.append(element('span',observedLabel,'observed'));
  legend.append(element('span',theoryLabel,'theory'));
  figure.append(legend);
  const lines = rows.map(({label}) => {
    const line = element('div',null,'chart-line');
    const bars = element('div',null,'chart-bars');
    const values = element('div',null,'chart-values');
    const name = element('span',label);
    const series = {};
    for (const [key,labelText] of [['observed',observedLabel],['theory',theoryLabel]]) {
      if (!labelText) continue;
      const track = element('span',null,'chart-track');
      const bar = element('span',null,key);
      track.append(bar);
      bars.append(track);
      const value = element('span');
      values.append(value);
      series[key] = {bar,value,labelText};
    }
    bars.setAttribute('aria-hidden','true');
    line.append(name,bars,values);
    figure.append(line);
    return {line,series};
  });
  container.replaceChildren(figure);
  return lines;
}

function plot(container,title,rows,observedLabel = '관측',theoryLabel = '이론') {
  const key = JSON.stringify([title,observedLabel,theoryLabel,...rows.map(row=>row.label)]);
  let chart = chartCache.get(container);
  if (chart?.key !== key) {
    chart = {key,lines:buildChart(container,title,rows,observedLabel,theoryLabel)};
    chartCache.set(container,chart);
  }
  const maximum = observedLabel ? Math.max(.0001,...rows.flatMap(row=>[row.observed ?? 0,row.theory])) : 1;
  for (const [index,row] of rows.entries()) {
    const {line,series} = chart.lines[index];
    line.classList.toggle('chart-selected',Boolean(row.selected));
    for (const [name,{bar,value,labelText}] of Object.entries(series)) {
      const amount = row[name];
      bar.style.width = `${(amount ?? 0) / maximum * 100}%`;
      const text = amount == null ? '—' : percent(amount);
      if (value.textContent !== text) {
        value.textContent = text;
        value.setAttribute('aria-label',labelText + ' ' + text);
      }
    }
  }
}

const ranks = '23456789TJQKA';
const suits = '♠♥♦♣';
// 다섯 장을 겹치지 않게 뽑아 cards에 담고 족보 번호를 돌려줍니다. 수십만 번 불러도 빠르도록 배열을 새로 만들지 않습니다.
const cards = [0,0,0,0,0];
const tally = new Uint8Array(13);
function dealHand() {
  for (let i=0;i<5;i++) {
    let card;
    do card = Math.floor(Math.random()*52); while (cards.lastIndexOf(card,i-1) !== -1 && i > 0);
    cards[i] = card;
  }
  tally.fill(0);
  let low = 12, high = 0, most = 0, pairs = 0, flush = true;
  for (let i=0;i<5;i++) {
    const rank = cards[i]%13;
    tally[rank]++;
    if (rank < low) low = rank;
    if (rank > high) high = rank;
    if (i && Math.floor(cards[i]/13) !== Math.floor(cards[0]/13)) flush = false;
  }
  for (let rank=0;rank<13;rank++) {
    if (tally[rank] > most) most = tally[rank];
    if (tally[rank] === 2) pairs++;
  }
  const straight = most === 1 && (high-low === 4 || (high === 12 && tally[0] && tally[1] && tally[2] && tally[3]));
  if (straight && flush) return low === 8 ? ROYAL : 8;
  if (most === 4) return 7;
  if (most === 3) return pairs ? 6 : flush ? 5 : 3;
  if (flush) return 5;
  if (straight) return 4;
  return pairs;
}
// 로얄 스트레이트 플러시 한 패를 cards에 담습니다.
function dealRoyal() {
  const suit = Math.floor(Math.random()*4);
  const order = [8,9,10,11,12].map(rank => [Math.random(),rank]).sort(([a],[b]) => a-b);
  order.forEach(([,rank],i) => { cards[i] = suit*13+rank; });
  return ROYAL;
}
function describe(hand) {
  return {hand,cards:cards.map(card => ranks[card%13]+suits[Math.floor(card/13)]),
    codes:cards.map(card => ranks[card%13]+'SHDC'[Math.floor(card/13)])};
}

const RANK_NAMES = {A:'에이스',T:'10',J:'잭',Q:'퀸',K:'킹'};
const SUIT_NAMES = {'♠':'스페이드','♥':'하트','♦':'다이아몬드','♣':'클로버'};
function cardImage(code,label,index,animate) {
  const image = new Image(90,126);
  image.src = `./cards/${code}.png`;
  image.alt = `${SUIT_NAMES[label.slice(-1)]} ${RANK_NAMES[label[0]] ?? label[0]}`;
  image.decoding = 'async';
  image.draggable = false;
  if (animate) {
    image.classList.add('deal');
    image.style.animationDelay = `${index*70}ms`;
  }
  return image;
}
// 카드 이미지를 미리 불러 연속 뽑기 중에도 깜빡이지 않게 합니다.
let cardsPreloaded = false;
function preloadCards() {
  if (cardsPreloaded) return;
  cardsPreloaded = true;
  for (const rank of 'A23456789TJQK') for (const suit of 'SHDC') new Image().src = `./cards/${rank}${suit}.png`;
}

function poker(panel, complete) {
  preloadCards();
  panel.innerHTML = '<div class="row"><button>5장</button><button class="blue">1,000패</button><button class="royal">로얄 스트레이트 플러시까지</button><button>초기화</button></div><p class="big-score" data-count><b>0</b><span>패</span></p><div class="poker-layout"><div class="stack"><div data-cards class="row poker-cards" aria-label="최근 뽑은 카드"></div><p data-summary></p><label data-progress hidden><progress aria-label="연속 뽑기" max="1000" value="0"></progress></label><div data-chart></div></div><section class="panel poker-history"><h3>뽑은 패</h3><ol data-history aria-label="최근 1,000패" tabindex="0"></ol></section></div><p class="status-message" role="status"></p>';
  const [once,many,royal,reset] = panel.querySelectorAll('button');
  const counter = panel.querySelector('[data-count] b');
  const display = panel.querySelector('[data-cards]');
  const summary = panel.querySelector('[data-summary]');
  const status = panel.querySelector('[role=status]');
  const progress = panel.querySelector('progress');
  const progressGroup = panel.querySelector('[data-progress]');
  const chart = panel.querySelector('[data-chart]');
  const history = panel.querySelector('[data-history]');
  const counts = new Array(pokerOdds.length).fill(0);
  let total = 0, frame = 0;
  const line = hand => element('li',`#${format(total)} · ${hand.cards.join(' ')} · ${pokerOdds[hand.hand][0]}`,hand.hand === ROYAL ? 'royal-line' : '');
  function push(log) {
    const previousTop = history.scrollTop;
    const previousHeight = history.scrollHeight;
    history.prepend(log);
    while (history.childElementCount > POKER_GOAL) history.lastElementChild.remove();
    if (previousTop > 0 && history.childElementCount < POKER_GOAL) {
      history.scrollTop = previousTop+history.scrollHeight-previousHeight;
    }
  }
  function show(last,animate) {
    display.replaceChildren(...last.codes.map((code,i) => cardImage(code,last.cards[i],i,animate)));
    summary.textContent = pokerOdds[last.hand][0];
    counter.textContent = format(total);
    render();
  }
  function draw(count) {
    const log = document.createDocumentFragment();
    let last;
    for (let i=0;i<count;i++) {
      last = describe(dealHand());
      counts[last.hand]++;
      total++;
      log.prepend(line(last));
    }
    push(log);
    show(last,count === 1);
  }
  function render() {
    plot(chart,'포커 패 분포',pokerOdds.map(([label,n],i) => ({label,observed:total ? counts[i]/total : null,theory:n/2598960})));
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    once.disabled = many.disabled = royal.disabled = false;
    royal.textContent = '로얄 스트레이트 플러시까지';
  }
  function checkCompletion() { if (total >= POKER_GOAL) complete(); }
  once.onclick = () => { draw(1); checkCompletion(); };
  many.onclick = () => {
    once.disabled = many.disabled = royal.disabled = true;
    progressGroup.hidden = false;
    progress.value = 0;
    status.textContent = '';
    history.scrollTop = 0;
    let elapsed = 0, drawn = 0, previous = performance.now();
    function animate(now) {
      elapsed += Math.min(60,Math.max(0,now-previous));
      previous = now;
      const goal = Math.min(POKER_GOAL,Math.floor(elapsed / POKER_DURATION * POKER_GOAL));
      if (goal > drawn) {
        draw(goal-drawn);
        drawn = goal;
        progress.value = drawn;
      }
      if (drawn < POKER_GOAL) { frame = requestAnimationFrame(animate); return; }
      stop();
      status.textContent = `+${format(POKER_GOAL)}패`;
      checkCompletion();
    }
    frame = requestAnimationFrame(animate);
  };
  // 로얄 스트레이트 플러시(649,740패에 한 번꼴)가 나올 때까지 쉬지 않고 뽑습니다. 다시 누르면 멈춥니다.
  royal.onclick = () => {
    if (frame) { stop(); status.textContent = '멈춤'; checkCompletion(); return; }
    once.disabled = many.disabled = true;
    royal.textContent = '멈추기';
    progressGroup.hidden = true;
    status.textContent = '1 / 649,740';
    const from = total;
    // 몇 번째 패에서 로얄이 나올지는 실제 확률(기하분포)대로 먼저 뽑고, 그만큼을 3~10초에 나눠 돌립니다.
    // 그 전까지의 패는 하나씩 진짜로 뽑으므로 분포 그래프도 실제 결과입니다.
    const goal = Math.max(1,Math.ceil(Math.log(1-Math.random())/Math.log1p(-ROYAL_ODDS)));
    const luck = -Math.expm1(goal*Math.log1p(-ROYAL_ODDS));
    const duration = ROYAL_TIME[0]+(ROYAL_TIME[1]-ROYAL_TIME[0])*luck;
    let shown = 0, drawn = 0, elapsed = 0, previous = performance.now();
    function run(now) {
      elapsed += Math.min(100,Math.max(0,now-previous));
      previous = now;
      const until = elapsed >= duration ? goal : Math.min(goal-1,Math.floor(goal*elapsed/duration));
      let hand = -1;
      while (drawn < until) {
        drawn++;
        if (drawn === goal) hand = dealRoyal();
        else do hand = dealHand(); while (hand === ROYAL);
        counts[hand]++;
        total++;
      }
      if (hand === ROYAL) {
        const last = describe(hand);
        stop();
        push(line(last));
        show(last,true);
        status.textContent = `${format(total-from)}패 만에!`;
        const host = panel.closest('dialog') ?? document.body;
        banner(host,'로얄 스트레이트 플러시!',`${format(total-from)}패 만에`,{duration:3200,grand:true});
        confetti(host,{count:240,duration:3400});
        checkCompletion();
        return;
      }
      counter.textContent = format(total);
      if (hand >= 0 && now-shown > 200) {
        shown = now;
        const last = describe(hand);
        push(line(last));
        show(last,false);
      }
      frame = requestAnimationFrame(run);
    }
    frame = requestAnimationFrame(run);
  };
  reset.onclick = () => {
    stop();
    counts.fill(0);
    counter.textContent = '0';
    total = 0;
    history.replaceChildren();
    display.replaceChildren();
    summary.textContent = status.textContent = '';
    progressGroup.hidden = true;
    render();
  };
  render();
  return stop;
}

const rollDice = () => 1 + Math.floor(Math.random()*6);
const diceModes = {
  sum:{name:'합',target:7,calculate:(a,b)=>a+b},
  product:{name:'곱',target:12,calculate:(a,b)=>a*b},
  diff:{name:'차',target:2,calculate:(a,b)=>Math.abs(a-b)}
};

const PIPS = {1:[5],2:[1,9],3:[1,5,9],4:[1,3,7,9],5:[1,3,5,7,9],6:[1,3,4,6,7,9]};
// 각 눈이 위(화면 쪽)를 보도록 주사위를 돌리는 각도 [X, Y]
const FACE_TURN = {1:[0,0],2:[-90,0],3:[0,-90],4:[0,90],5:[90,0],6:[0,180]};
const FACE_PLACE = {1:'translateZ(var(--h))',2:'rotateX(90deg) translateZ(var(--h))',3:'rotateY(90deg) translateZ(var(--h))',
  4:'rotateY(-90deg) translateZ(var(--h))',5:'rotateX(-90deg) translateZ(var(--h))',6:'rotateY(180deg) translateZ(var(--h))'};

function makeDie() {
  const position = element('div',null,'die-pos');
  const shadow = element('span',null,'die-shadow');
  const lift = element('div',null,'die-lift');
  const cube = element('div',null,'die');
  for (const value of [1,2,3,4,5,6]) {
    const face = element('span',null,'die-face');
    face.style.transform = FACE_PLACE[value];
    for (let cell=1;cell<=9;cell++) face.append(element('i',null,PIPS[value].includes(cell) ? 'pip' : ''));
    cube.append(face);
  }
  lift.append(cube);
  position.append(shadow,lift);
  return {position,shadow,lift,cube,x:0,y:0,turn:[0,0,0]};
}

function throwDie(die,value,slot,table,quick) {
  const width = table.clientWidth, height = table.clientHeight;
  const x = width*(slot ? .64 : .36) + (Math.random()-.5)*width*.16 - 36;
  const y = height*.5 + (Math.random()-.5)*height*.3 - 36;
  const startX = x + (Math.random()-.5)*120, startY = -110;
  const spins = quick ? 1 : 2 + Math.floor(Math.random()*2);
  const [faceX,faceY] = FACE_TURN[value];
  const z = Math.floor(Math.random()*360);
  const end = [faceX + 360*spins*(Math.random() < .5 ? 1 : -1),faceY + 360*spins,z];
  const from = `rotateZ(${z+200}deg) rotateX(${end[0]+150}deg) rotateY(${end[1]-210}deg)`;
  const to = `rotateZ(${z}deg) rotateX(${end[0]}deg) rotateY(${end[1]}deg)`;
  const duration = quick ? 650 : 1150 + Math.random()*200;
  const timing = {duration,fill:'forwards'};
  die.position.animate([
    {transform:`translate(${startX}px,${startY}px)`},
    {transform:`translate(${x+(startX-x)*.25}px,${y-18}px)`,offset:.5},
    {transform:`translate(${x}px,${y}px)`}
  ],{...timing,easing:'cubic-bezier(.2,.7,.3,1)'});
  die.lift.animate([
    {transform:'translateZ(186px)'},
    {transform:'translateZ(36px)',offset:.42,easing:'ease-out'},
    {transform:'translateZ(70px)',offset:.58,easing:'ease-in'},
    {transform:'translateZ(36px)',offset:.74,easing:'ease-out'},
    {transform:'translateZ(45px)',offset:.84,easing:'ease-in'},
    {transform:'translateZ(36px)'}
  ],timing);
  die.cube.animate([{transform:from},{transform:to}],{...timing,easing:'cubic-bezier(.15,.6,.25,1)'});
  die.shadow.animate([
    {transform:'scale(.45)',opacity:.12},
    {transform:'scale(1)',opacity:.45,offset:.42},
    {transform:'scale(.8)',opacity:.3,offset:.58},
    {transform:'scale(1)',opacity:.45,offset:.74},
    {transform:'scale(1)',opacity:.45}
  ],timing);
  return duration;
}

function dice(panel, complete) {
  panel.innerHTML = '<div class="row dice-mission"><label>두 눈<select data-mode><option value="sum">합</option><option value="product">곱</option><option value="diff">차</option></select></label><label>목표<select data-target></select></label></div><p class="big-score" data-odds></p><div class="row"><button>1회</button><button class="blue">100회</button><button>초기화</button></div><div class="dice-stage" aria-hidden="true"><div class="dice-table" data-table></div></div><p role="status"></p><div data-chart></div>';
  const select = panel.querySelector('[data-mode]');
  const targetSelect = panel.querySelector('[data-target]');
  const odds = panel.querySelector('[data-odds]');
  const targets = Object.fromEntries(Object.entries(diceModes).map(([mode,{target}]) => [mode,target]));
  const [once,many,reset] = panel.querySelectorAll('button');
  const table = panel.querySelector('[data-table]');
  const summary = panel.querySelector('[role=status]');
  const chart = panel.querySelector('[data-chart]');
  const observations = {};
  const pair = [makeDie(),makeDie()];
  table.append(pair[0].position,pair[1].position);
  for (const [i,die] of pair.entries()) {
    die.position.style.transform = `translate(${i ? 200 : 110}px,60px)`;
  }
  let total = 0, recent, rolling = false, timer = 0;
  for (const mode of Object.keys(diceModes)) observations[mode] = new Map();
  const theoretical = Object.fromEntries(Object.entries(diceModes).map(([key,{calculate}]) => {
    const counts = new Map();
    for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) {
      const value = calculate(a,b);
      counts.set(value,(counts.get(value) ?? 0)+1);
    }
    return [key,[...counts.entries()].sort(([a],[b])=>a-b)];
  }));
  // 나올 수 있는 값만 목표로 고를 수 있습니다. (합 2~12, 차 0~5, 곱은 1·2·3·4·5·6·8…36)
  function fillTargets() {
    targetSelect.replaceChildren(...theoretical[select.value].map(([number]) => new Option(String(number),String(number))));
    targetSelect.value = String(targets[select.value]);
  }
  function render() {
    const mode = select.value;
    const {name} = diceModes[mode];
    const target = targets[mode];
    const ways = theoretical[mode].find(([number]) => number === target)[1];
    odds.replaceChildren(element('b',`${ways}/36`),element('span',`${name} ${target} · ${percent(ways/36)}`));
    const counts = observations[mode];
    const hits = counts.get(target) ?? 0;
    plot(chart,`주사위 두 개의 ${name}`,theoretical[mode].map(([number,n]) => ({
      label:String(number),observed:total ? (counts.get(number) ?? 0)/total : null,theory:n/36,selected:number === target
    })));
    summary.textContent = rolling ? '데구르르…' : recent ? `${recent.join(' · ')} → 성공 ${format(hits)} / ${format(total)}회 (${percent(hits/total)})` : '';
  }
  function roll(count) {
    if (rolling) return;
    const outcomes = Array.from({length:count},() => [rollDice(),rollDice()]);
    const outcome = outcomes.at(-1);
    rolling = true;
    once.disabled = many.disabled = true;
    render();
    const quick = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = Math.max(...pair.map((die,i) => throwDie(die,outcome[i],i,table,quick)));
    timer = setTimeout(() => {
      rolling = false;
      once.disabled = many.disabled = false;
      for (const pair of outcomes) {
        for (const [mode,{calculate}] of Object.entries(diceModes)) {
          const counts = observations[mode];
          const result = calculate(...pair);
          counts.set(result,(counts.get(result) ?? 0)+1);
        }
      }
      total += count;
      recent = outcome;
      render();
      if (total >= DICE_GOAL) complete();
    },duration);
  }
  select.onchange = () => { fillTargets(); render(); };
  targetSelect.onchange = () => { targets[select.value] = Number(targetSelect.value); render(); };
  once.onclick = () => roll(1);
  many.onclick = () => roll(100);
  reset.onclick = () => {
    clearTimeout(timer);
    rolling = false;
    once.disabled = many.disabled = false;
    for (const counts of Object.values(observations)) counts.clear();
    total = 0; recent = null; render();
  };
  fillTargets();
  render();
  return () => clearTimeout(timer);
}

const jackpot = 1/8145060;
const probability = trials => -Math.expm1(trials*Math.log1p(-jackpot));

const LOTTO_START = 1400000;   // 처음 1초에 추첨하는 횟수. 시간이 지날수록 빨라집니다.
const BALL_DELAY = 520;        // 당첨 공이 하나씩 나오는 간격(ms)
function sixNumbers() {
  const picked = new Set();
  while (picked.size < 6) picked.add(1+Math.floor(Math.random()*45));
  return [...picked].sort((a,b) => a-b);
}
function ball(number,className = '') {
  const node = element('span',number,'ball ' + className);
  node.dataset.tone = Math.min(4,Math.floor((number-1)/10));
  return node;
}

// 통 안의 공: 돌리는 동안에는 사방으로 튀고, 멈추면 바닥에 가라앉습니다. 벽은 통 모양(타원)입니다.
const BALL_R = 17;
function tumble(windowBox,drum) {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const balls = Array.from({length:14},() => {
    const node = ball(1+Math.floor(Math.random()*45));
    windowBox.append(node);
    return {node,x:(Math.random()-.5)*120,y:(Math.random()-.5)*80,vx:0,vy:0,turn:0};
  });
  function step(dt,blow) {
    const a = windowBox.clientWidth/2-BALL_R, b = windowBox.clientHeight/2-BALL_R;
    if (a <= 0 || b <= 0) return;
    const kick = blow ? 2600*Math.sqrt(dt) : 0;
    for (const one of balls) {
      one.vx += (Math.random()-.5)*kick;
      one.vy += (Math.random()-.5)*kick + (blow ? 260 : 1100)*dt;
      const drag = Math.exp(-(blow ? 1.2 : 1.8)*dt);
      one.vx *= drag;
      one.vy *= drag;
      one.x += one.vx*dt;
      one.y += one.vy*dt;
    }
    for (let i=0;i<balls.length;i++) for (let j=i+1;j<balls.length;j++) {
      const p = balls[i], q = balls[j];
      let dx = q.x-p.x, dy = q.y-p.y;
      const gap = Math.hypot(dx,dy) || 1;
      if (gap >= BALL_R*2) continue;
      dx /= gap; dy /= gap;
      const push = (BALL_R*2-gap)/2;
      p.x -= dx*push; p.y -= dy*push;
      q.x += dx*push; q.y += dy*push;
      const hit = (p.vx-q.vx)*dx+(p.vy-q.vy)*dy;
      if (hit > 0) { p.vx -= hit*dx*.9; p.vy -= hit*dy*.9; q.vx += hit*dx*.9; q.vy += hit*dy*.9; }
    }
    for (const one of balls) {
      const far = Math.hypot(one.x/a,one.y/b);
      if (far > 1) {
        one.x /= far;
        one.y /= far;
        const nx = one.x/(a*a), ny = one.y/(b*b), size = Math.hypot(nx,ny) || 1;
        const out = (one.vx*nx+one.vy*ny)/size;
        if (out > 0) {
          const back = (blow ? 1.9 : 1.35)*out/size;
          one.vx -= back*nx;
          one.vy -= back*ny;
          if (blow && one.y > 0) one.vy -= 160+Math.random()*260; // 아래에서 불어 올리는 바람
        }
      }
      one.turn += one.vx*dt*1.5;
    }
  }
  function place() {
    const cx = windowBox.clientWidth/2-BALL_R, cy = windowBox.clientHeight/2-BALL_R;
    for (const {node,x,y,turn} of balls) node.style.transform = `translate(${cx+x}px,${cy+y}px) rotate(${turn}deg)`;
  }
  for (let i=0;i<240;i++) step(1/60,false);
  place();
  if (still) return () => {};
  let last = performance.now(), frame = requestAnimationFrame(function move(now) {
    const dt = Math.min(.034,Math.max(0,(now-last)/1000));
    last = now;
    step(dt,drum.classList.contains('spin'));
    place();
    frame = requestAnimationFrame(move);
  });
  return () => cancelAnimationFrame(frame);
}

function lotto(panel,{save,complete}) {
  panel.innerHTML = `<div class="lotto">
    <p class="big-score"><b data-count>0</b><span>회</span></p>
    <div class="lotto-drum" aria-hidden="true"><div class="lotto-window" data-window></div></div>
    <div class="lotto-tray" data-tray></div>
    <div class="lotto-mine"><small>내 번호</small><div data-mine></div></div>
  </div>
  <div class="row lotto-buttons"><button class="blue">1등까지 추첨</button><button>번호 바꾸기</button></div>
  <p class="big-line" role="status">1 / 8,145,060</p><div data-chart></div>`;
  const [start,change] = panel.querySelectorAll('button');
  const status = panel.querySelector('[role=status]');
  const counter = panel.querySelector('[data-count]');
  const drum = panel.querySelector('.lotto-drum');
  const windowBox = panel.querySelector('[data-window]');
  const tray = panel.querySelector('[data-tray]');
  const mineBox = panel.querySelector('[data-mine]');
  const chart = panel.querySelector('[data-chart]');
  let mine = sixNumbers(), count = 0, frame = 0, timers = [], pending = null;
  const stopDrum = tumble(windowBox,drum);
  const showMine = () => mineBox.replaceChildren(...mine.map(number => ball(number)));
  const render = () => plot(chart,'1등이 한 번이라도 나올 확률',[
    {label:'10만 회',theory:probability(100000)},
    {label:'100만 회',theory:probability(1000000)},
    {label:'814만 회',theory:probability(8145060)},
    {label:'지금',theory:probability(count),selected:true}
  ],null,'이론');
  function idle() {
    cancelAnimationFrame(frame);
    frame = 0;
    drum.classList.remove('spin');
    start.textContent = count ? '다시 추첨' : '1등까지 추첨';
    start.disabled = change.disabled = false;
  }
  // 추첨이 끝난 결과를 저장합니다. 공이 나오는 도중에 창을 닫아도 기록은 남습니다.
  function settle() {
    if (pending === null) return;
    const score = pending;
    pending = null;
    // 가장 빨리 나온 기록과 가장 오래 걸린 기록을 둘 다 남깁니다.
    void (async () => {
      const least = await save('lotto',score);
      const most = await save('lotto_max',score);
      if (least?.place && most?.place && !frame) status.textContent = `1등! ${format(score)}회 만에 · 최소 ${least.place}위 · 최다 ${most.place}위`;
    })();
    complete();
  }
  function reveal() {
    pending = count;
    counter.textContent = format(count);
    start.disabled = change.disabled = true;
    status.textContent = '1등 번호!';
    tray.replaceChildren();
    mine.forEach((number,i) => timers.push(setTimeout(() => {
      tray.append(ball(number,'drop hit'));
      mineBox.children[i].classList.add('hit');
    },300+i*BALL_DELAY)));
    timers.push(setTimeout(() => {
      idle();
      status.textContent = `1등! ${format(count)}회 만에`;
      const host = panel.closest('dialog') ?? document.body;
      banner(host,'1등 당첨!',`${format(count)}회 만에`,{duration:2600,grand:true});
      confetti(host,{count:200,duration:3000});
      render();
      settle();
    },300+6*BALL_DELAY+350));
  }
  start.onclick = () => {
    if (frame) { idle(); status.textContent = '멈춤'; render(); return; }
    count = 0;
    showMine();
    tray.replaceChildren();
    start.textContent = '멈추기';
    change.disabled = true;
    drum.classList.add('spin');
    status.textContent = '추첨 중…';
    const began = performance.now();
    let last = began, shown = 0;
    const batch = now => {
      const dt = Math.min(.05,Math.max(0,(now-last)/1000));
      last = now;
      const draws = Math.min(400000,Math.ceil(LOTTO_START*dt*(1+(now-began)/2500)));
      for (let i=0;i<draws;i++) {
        count++;
        if (Math.random() < jackpot) {
          idle();
          reveal();
          return;
        }
      }
      counter.textContent = format(count);
      if (now-shown >= 110) {
        shown = now;
        // 지금 추첨한 번호 예시. 1등(6개 일치)은 위의 추첨에서만 나옵니다.
        let numbers;
        do numbers = sixNumbers(); while (numbers.every(number => mine.includes(number)));
        tray.replaceChildren(...numbers.map(number => ball(number,mine.includes(number) ? 'hit' : 'miss')));
        render();
      }
      frame = requestAnimationFrame(batch);
    };
    frame = requestAnimationFrame(batch);
  };
  change.onclick = () => { mine = sixNumbers(); showMine(); tray.replaceChildren(); };
  showMine();
  render();
  return () => {
    cancelAnimationFrame(frame);
    stopDrum();
    timers.forEach(clearTimeout);
    settle();
  };
}

export function stats({body,save,signal,complete}) {
  body.innerHTML = '<div class="stack"><div class="row stats-tabs"><button type="button" data-kind="poker">포커</button><button type="button" data-kind="dice">주사위</button><button type="button" data-kind="lotto">로또</button></div><div class="stack" data-experiment></div></div>';
  const tabs = body.querySelectorAll('[data-kind]');
  const panel = body.querySelector('[data-experiment]');
  let stop = () => {};
  function open(kind) {
    stop();
    for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.kind === kind));
    if (kind === 'poker') stop = poker(panel,complete);
    else if (kind === 'dice') stop = dice(panel,complete);
    else stop = lotto(panel,{save,complete});
  }
  for (const tab of tabs) tab.onclick = () => open(tab.dataset.kind);
  open('poker');
  signal.addEventListener('abort',() => stop(),{once:true});
}
