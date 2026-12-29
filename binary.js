import {element} from './ui.js';

// 비트 러시: 목표 십진수를 5비트 이진수로 바꾸는 게임. 빠르고 정확할수록 점수가 높습니다.
export const BINARY_ROUNDS = 10;
export const BINARY_PASS = 65;

const PLACES = [16,8,4,2,1];
const BASE = 5;        // 정답 기본 점수
const BONUS = 5;       // 속도 보너스 최대
const BONUS_TIME = 20;   // 이 시간(초)이 지나면 속도 보너스 0
const MAX_SCORE = BINARY_ROUNDS * (BASE + BONUS);

const toBits = n => n.toString(2).padStart(PLACES.length,'0');
const seconds = ms => (ms / 1000).toFixed(1);

// 라운드가 올라갈수록 큰 수: 1~3번 7까지, 4~7번 15까지, 8~10번 31까지
function range(round) {
  if (round < 3) return [1,7];
  if (round < 7) return [8,15];
  return [16,31];
}

export function binary({body,save,signal,complete}) {
  body.innerHTML = `<div class="binary stack">
    <div class="row binary-tabs">
      <button type="button" data-tab="learn" aria-pressed="true">① 이진수란?</button>
      <button type="button" data-tab="play" aria-pressed="false">② 게임하기</button>
    </div>
    <section data-panel="learn" class="binary-learn stack">
      <p class="binary-formula"><b>0</b> 꺼짐 · <b>1</b> 켜짐</p>
      <div class="binary-example" aria-label="13을 이진수로 나타낸 예시">
        ${PLACES.map(place => `<span><small>${place}</small><b class="${13 & place ? 'on' : ''}">${13 & place ? 1 : 0}</b></span>`).join('')}
      </div>
      <p class="binary-formula"><b>8 + 4 + 1 = 13</b> → <code>01101</code></p>
      <p>켜진 자리 더하기 · 큰 자리부터</p>
      <ul class="keyword-list"><li><b>${BINARY_ROUNDS}</b>문제</li><li><b>${MAX_SCORE}</b>점 만점</li><li><b>${BINARY_PASS}</b>점 이수</li><li>빠를수록 <b>+${BONUS}</b></li></ul>
      <button type="button" class="blue" data-go>시작</button>
    </section>
    <section data-panel="play" class="binary-play stack" hidden>
      <div class="row binary-hud"><span data-round>준비</span><span data-time>0.0초</span><strong data-score>0점</strong></div>
      <p class="binary-target">목표 수 <b data-target>?</b></p>
      <div class="binary-bits" data-bits></div>
      <div class="binary-mark" data-mark aria-hidden="true" hidden></div>
      <p class="muted binary-keys">키보드 1~5 · Enter 제출 · Backspace 지우기</p>
      <p role="status" data-status>준비</p>
      <div class="row"><button type="button" class="blue" data-submit disabled>제출</button><button type="button" data-start>시작</button></div>
    </section>
  </div>`;
  const $ = selector => body.querySelector(selector);
  const tabs = body.querySelectorAll('[data-tab]');
  const panels = body.querySelectorAll('[data-panel]');
  const bitsBox = $('[data-bits]');
  const status = $('[data-status]');
  const submit = $('[data-submit]');
  const start = $('[data-start]');

  function show(name) {
    for (const tab of tabs) tab.setAttribute('aria-pressed',String(tab.dataset.tab === name));
    for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
    if (name === 'play') start.focus();
  }
  for (const tab of tabs) tab.onclick = () => show(tab.dataset.tab);
  $('[data-go]').onclick = () => show('play');

  let bits = Array(PLACES.length).fill(0);
  const bitButtons = PLACES.map((place,index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'binary-bit';
    node.innerHTML = `<small>${place}</small><b>0</b><kbd aria-hidden="true">${index+1}</kbd>`;
    node.onclick = () => toggle(index);
    bitsBox.append(node);
    return node;
  });

  let state = 'idle', round = 0, score = 0, correct = 0, target = 0, startedAt = 0, totalTime = 0;
  let used = new Set(), timer = 0, nextTimer = 0;

  // 맞으면 ✓, 틀리면 ✕를 크게 띄웁니다.
  const mark = $('[data-mark]');
  function showMark(right) {
    mark.hidden = right == null;
    if (right == null) return;
    mark.className = 'binary-mark ' + (right ? 'right' : 'wrong');
    mark.replaceChildren(element('b',right ? '✓' : '✕'),element('span',right ? '정답!' : '오답'));
  }
  function drawBits(reveal) {
    bitButtons.forEach((node,index) => {
      node.querySelector('b').textContent = bits[index];
      node.classList.toggle('on',bits[index] === 1);
      node.classList.toggle('should',Boolean(reveal) && reveal[index] === '1');
      node.classList.toggle('right',state === 'checking' && !reveal && bits[index] === 1);
      node.disabled = state !== 'asking';
      node.setAttribute('aria-label',`${PLACES[index]}의 자리 ${bits[index]}`);
    });
  }
  function hud() {
    $('[data-round]').textContent = state === 'idle' ? '준비' : `${Math.min(round+1,BINARY_ROUNDS)} / ${BINARY_ROUNDS}문제`;
    $('[data-score]').textContent = `${score.toLocaleString('ko-KR')}점`;
  }
  function toggle(index) {
    if (state !== 'asking') return;
    bits[index] ^= 1;
    drawBits();
  }
  function ask() {
    const [min,max] = range(round);
    do target = min + Math.floor(Math.random()*(max-min+1)); while (used.has(target));
    used.add(target);
    bits = Array(PLACES.length).fill(0);
    state = 'asking';
    startedAt = performance.now();
    $('[data-target]').textContent = target;
    status.textContent = '켜진 자리의 합 = 목표 수';
    submit.disabled = false;
    showMark(null);
    hud();
    drawBits();
  }
  function answer() {
    if (state !== 'asking') return;
    const spent = performance.now() - startedAt;
    totalTime += spent;
    const value = bits.reduce((sum,bit,index) => sum + bit*PLACES[index],0);
    state = 'checking';
    submit.disabled = true;
    showMark(value === target);
    if (value === target) {
      const gained = BASE + Math.round(BONUS * Math.max(0,1 - spent/1000/BONUS_TIME));
      score += gained;
      correct++;
      status.textContent = `정답! ${seconds(spent)}초 · +${gained}점`;
      drawBits();
    } else {
      status.textContent = `오답 · ${target} = ${toBits(target)}`;
      drawBits(toBits(target));
    }
    hud();
    nextTimer = setTimeout(() => {
      round++;
      if (round < BINARY_ROUNDS) ask(); else finish();
    },value === target ? 1000 : 2000);
  }
  function finish() {
    state = 'done';
    clearInterval(timer);
    const passed = score >= BINARY_PASS;
    status.textContent = `${score}점 · 정답 ${correct}/${BINARY_ROUNDS} · 평균 ${seconds(totalTime/BINARY_ROUNDS)}초`
      + (passed ? '' : ` · ${BINARY_PASS-score}점 부족`);
    $('[data-target]').textContent = '✓';
    start.textContent = '다시 하기';
    start.focus();
    showMark(null);
    hud();
    drawBits();
    const summary = status.textContent;
    if (score > 0) void save('binary',score).then(result => {
      if (result?.place && state === 'done') status.textContent = `${summary} · 내 순위 ${result.place}위`;
    });
    if (passed) complete();
  }
  start.onclick = () => {
    clearTimeout(nextTimer);
    clearInterval(timer);
    round = 0; score = 0; correct = 0; totalTime = 0; used = new Set();
    start.textContent = '처음부터';
    timer = setInterval(() => {
      if (state === 'asking') $('[data-time]').textContent = seconds(performance.now() - startedAt) + '초';
    },100);
    ask();
    bitButtons[0].focus();
  };
  submit.onclick = answer;
  // 제출하면 단추가 꺼지면서 초점이 사라지므로, 초점이 어디에 있든 듣도록 document에 답니다.
  document.addEventListener('keydown',event => {
    if (state !== 'asking' || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    const place = /^(?:Digit|Numpad)([1-5])$/.exec(event.code);
    if (place) { event.preventDefault(); toggle(Number(place[1])-1); }
    else if (event.key === 'Enter') {
      if (event.target.closest?.('[data-start],[data-tab],#close')) return;
      event.preventDefault();
      answer();
    }
    else if (event.key === 'Backspace') { event.preventDefault(); bits = Array(PLACES.length).fill(0); drawBits(); }
  },{signal});
  signal.addEventListener('abort',() => { clearInterval(timer); clearTimeout(nextTimer); },{once:true});
  hud();
  drawBits();
}
