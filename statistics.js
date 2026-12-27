import {element} from './ui.js';

export const POKER_GOAL = 1000;
export const DICE_GOAL = 200;
const POKER_DURATION = 5000;
const format = number => number.toLocaleString('ko-KR');
const percent = rate => (rate * 100).toLocaleString('ko-KR',{maximumFractionDigits:3}) + '%';
const pokerOdds = [
  ['하이 카드',1302540],['원 페어',1098240],['투 페어',123552],['트리플',54912],
  ['스트레이트',10200],['플러시',5108],['풀하우스',3744],['포카드',624],['스트레이트 플러시',40]
];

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

function pokerHand() {
  const ranks = '23456789TJQKA';
  const suits = '♠♥♦♣';
  const cards = new Set();
  while (cards.size < 5) cards.add(Math.floor(Math.random() * 52));
  const values = [...cards].map(card => card % 13);
  const groups = [...new Set(values)].map(rank => values.filter(value => value === rank).length).sort((a,b) => b-a);
  const flush = new Set([...cards].map(card => Math.floor(card / 13))).size === 1;
  const straight = groups.length === 5 && (Math.max(...values)-Math.min(...values) === 4 || [12,0,1,2,3].every(rank => values.includes(rank)));
  const hand = straight && flush ? 8 : groups[0] === 4 ? 7
    : groups[0] === 3 && groups[1] === 2 ? 6 : flush ? 5 : straight ? 4
    : groups[0] === 3 ? 3 : groups[1] === 2 ? 2 : groups[0] === 2 ? 1 : 0;
  return {hand,cards:[...cards].map(card => ranks[card % 13] + suits[Math.floor(card / 13)]),
    codes:[...cards].map(card => ranks[card % 13] + 'SHDC'[Math.floor(card / 13)])};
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
  panel.innerHTML = '<div class="row"><button>5장 뽑기</button><button class="blue">1,000패 연속 뽑기</button><button>초기화</button></div><div class="poker-layout"><div class="stack"><div data-cards class="row poker-cards" aria-label="최근 뽑은 카드"></div><p data-summary></p><label data-progress hidden>연속 뽑기<progress max="1000" value="0"></progress></label><div data-chart></div></div><section class="panel poker-history"><h3>뽑은 패</h3><ol data-history aria-label="최근 1,000패" tabindex="0"></ol></section></div><p class="status-message" role="status"></p>';
  const [once,many,reset] = panel.querySelectorAll('button');
  const display = panel.querySelector('[data-cards]');
  const summary = panel.querySelector('[data-summary]');
  const status = panel.querySelector('[role=status]');
  const progress = panel.querySelector('progress');
  const progressGroup = panel.querySelector('[data-progress]');
  const chart = panel.querySelector('[data-chart]');
  const history = panel.querySelector('[data-history]');
  const counts = new Array(9).fill(0);
  let total = 0, frame = 0;
  function draw(count) {
    const log = document.createDocumentFragment();
    let last;
    for (let i=0;i<count;i++) {
      last = pokerHand();
      counts[last.hand]++;
      total++;
      log.prepend(element('li',`#${format(total)} · ${last.cards.join(' ')} · ${pokerOdds[last.hand][0]}`));
    }
    const previousTop = history.scrollTop;
    const previousHeight = history.scrollHeight;
    history.prepend(log);
    while (history.childElementCount > POKER_GOAL) history.lastElementChild.remove();
    if (previousTop > 0 && history.childElementCount < POKER_GOAL) {
      history.scrollTop = previousTop+history.scrollHeight-previousHeight;
    }
    display.replaceChildren(...last.codes.map((code,i) => cardImage(code,last.cards[i],i,count === 1)));
    summary.textContent = `최근 ${pokerOdds[last.hand][0]} · 누적 ${format(total)}패`;
    render();
  }
  function render() {
    plot(chart,'포커 패 분포',pokerOdds.map(([label,n],i) => ({label,observed:total ? counts[i]/total : null,theory:n/2598960})));
  }
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
    once.disabled = many.disabled = false;
  }
  function checkCompletion() { if (total >= POKER_GOAL) complete(); }
  once.onclick = () => { draw(1); checkCompletion(); };
  many.onclick = () => {
    once.disabled = many.disabled = true;
    progressGroup.hidden = false;
    progress.value = 0;
    status.textContent = '연속 뽑기를 시작합니다.';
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
      status.textContent = `${format(POKER_GOAL)}패 연속 뽑기 완료`;
      checkCompletion();
    }
    frame = requestAnimationFrame(animate);
  };
  reset.onclick = () => {
    stop();
    counts.fill(0);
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
  panel.innerHTML = '<div class="row dice-mission"><label>두 눈의<select data-mode><option value="sum">합</option><option value="product">곱</option><option value="diff">차</option></select></label><label>목표 숫자<select data-target></select></label></div><p data-odds></p><div class="row"><button>한 번 굴리기</button><button class="blue">100회 굴리기</button><button>초기화</button></div><div class="dice-stage" aria-hidden="true"><div class="dice-table" data-table></div></div><p role="status"></p><div data-chart></div>';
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
    odds.textContent = `미션: ${name} = ${target} · 36가지 중 ${ways}가지 (${percent(ways/36)})`;
    const counts = observations[mode];
    const hits = counts.get(target) ?? 0;
    plot(chart,`주사위 두 개의 ${name}`,theoretical[mode].map(([number,n]) => ({
      label:String(number),observed:total ? (counts.get(number) ?? 0)/total : null,theory:n/36,selected:number === target
    })));
    summary.textContent = rolling ? '데구르르…' : recent ? `최근 ${recent.join(', ')} · 미션 성공 ${format(hits)} / ${format(total)}회 (${percent(hits/total)})` : '';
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

function lotto(panel,{save,complete}) {
  panel.innerHTML = '<p>한 번의 1등 확률은 1 / 8,145,060입니다.</p><div class="row"><button class="blue">1등까지 자동 추첨</button><button disabled>중지</button><button disabled>횟수 저장</button></div><p role="status"></p><div data-chart></div>';
  const [start,cancel,record] = panel.querySelectorAll('button');
  const status = panel.querySelector('[role=status]');
  const chart = panel.querySelector('[data-chart]');
  let count = 0, frame = 0, lastDraw = 0, generation = 0;
  const render = () => plot(chart,'해당 횟수 안에 한 번 이상 1등일 확률',[
    {label:'10만 회',theory:probability(100000)},
    {label:'100만 회',theory:probability(1000000)},
    {label:'814만 회',theory:probability(8145060)},
    {label:'현재 추첨',theory:probability(count),selected:true}
  ],null,'누적 이론 확률');
  start.onclick = () => {
    generation++;
    count = 0;
    lastDraw = 0;
    start.disabled = true;
    cancel.disabled = false;
    record.disabled = true;
    const batch = now => {
      for (let i=0;i<250000;i++) {
        count++;
        if (Math.random() < jackpot) {
          status.textContent = `1등 당첨 · ${format(count)}회`;
          start.disabled = false;
          cancel.disabled = true;
          record.disabled = false;
          render();
          complete();
          return;
        }
      }
      if (now-lastDraw >= 120) {
        status.textContent = `${format(count)}회 추첨 중…`;
        render();
        lastDraw = now;
      }
      frame = requestAnimationFrame(batch);
    };
    frame = requestAnimationFrame(batch);
  };
  cancel.onclick = () => {
    cancelAnimationFrame(frame);
    status.textContent = `${format(count)}회에서 중지했습니다.`;
    start.disabled = false;
    cancel.disabled = true;
    render();
  };
  record.onclick = async () => {
    const attempt = generation;
    record.disabled = true;
    const saved = await save('lotto',count);
    if (panel.isConnected && attempt === generation) record.disabled = saved;
  };
  render();
  return () => cancelAnimationFrame(frame);
}

export function stats({body,save,signal,complete}) {
  body.innerHTML = '<div class="stack"><label>실험 종류<select><option value="poker">포커 패</option><option value="dice">주사위 두 개</option><option value="lotto">로또 6/45</option></select></label><div class="stack" data-experiment></div></div>';
  const select = body.querySelector('select');
  const panel = body.querySelector('[data-experiment]');
  let stop = () => {};
  select.onchange = () => {
    stop();
    stop = () => {};
    if (select.value === 'poker') stop = poker(panel,complete);
    else if (select.value === 'dice') stop = dice(panel,complete);
    else stop = lotto(panel,{save,complete});
  };
  select.onchange();
  signal.addEventListener('abort',() => stop(),{once:true});
}
