// 비트 러시: 목표 십진수를 8비트 이진수로 바꾸는 게임. 빠르고 정확할수록 점수가 높습니다.
export const BINARY_ROUNDS = 10;
export const BINARY_PASS = 1300;

const PLACES = [128,64,32,16,8,4,2,1];
const BASE = 100;        // 정답 기본 점수
const BONUS = 100;       // 속도 보너스 최대
const BONUS_TIME = 20;   // 이 시간(초)이 지나면 속도 보너스 0
const MAX_SCORE = BINARY_ROUNDS * (BASE + BONUS);

const toBits = n => n.toString(2).padStart(8,'0');
const seconds = ms => (ms / 1000).toFixed(1);

// 라운드가 올라갈수록 큰 수: 1~3번 4비트, 4~7번 6비트, 8~10번 8비트
function range(round) {
  if (round < 3) return [1,15];
  if (round < 7) return [16,63];
  return [64,255];
}

export function binary({body,signal,complete}) {
  body.innerHTML = `<div class="binary stack">
    <div class="row binary-tabs">
      <button type="button" data-tab="learn" aria-pressed="true">① 이진수란?</button>
      <button type="button" data-tab="play" aria-pressed="false">② 게임하기</button>
    </div>
    <section data-panel="learn" class="binary-learn stack">
      <p><b>이진수</b>는 0과 1, 두 숫자만으로 수를 나타내는 방법이에요. 컴퓨터는 전기가 꺼짐(0)·켜짐(1) 두 상태로 모든 정보를 저장하기 때문에 이진수를 써요.</p>
      <p>자리마다 값이 정해져 있어요. 오른쪽 끝이 1이고, 왼쪽으로 갈수록 <b>2배</b>씩 커져요. 1인 자리의 값을 모두 더하면 그 수가 돼요.</p>
      <div class="binary-example" aria-label="13을 이진수로 나타낸 예시">
        ${PLACES.map(place => `<span><small>${place}</small><b class="${13 & place ? 'on' : ''}">${13 & place ? 1 : 0}</b></span>`).join('')}
      </div>
      <p class="binary-formula">예) <b>13</b> = 8 + 4 + 1 → <code>00001101</code></p>
      <p><b>바꾸는 요령</b>: 목표 수보다 크지 않은 가장 큰 자리부터 켜고, 남은 수로 다음 자리를 채워요.<br>
        예) 45 → 32를 켜면 13 남음 → 8을 켜면 5 남음 → 4를 켜면 1 남음 → 1을 켬 → <code>00101101</code></p>
      <p class="muted">게임: 문제 ${BINARY_ROUNDS}개 · 정답 ${BASE}점 + 빨리 풀수록 속도 보너스 최대 ${BONUS}점 · 틀리면 0점 · ${MAX_SCORE.toLocaleString('ko-KR')}점 만점 중 <b>${BINARY_PASS.toLocaleString('ko-KR')}점 이상이면 이수</b></p>
      <button type="button" class="blue" data-go>게임하러 가기</button>
    </section>
    <section data-panel="play" class="binary-play stack" hidden>
      <div class="row binary-hud"><span data-round>준비</span><span data-time>0.0초</span><strong data-score>0점</strong></div>
      <p class="binary-target">목표 수 <b data-target>?</b></p>
      <div class="binary-bits" data-bits></div>
      <p class="muted binary-keys">비트를 눌러 0↔1 바꾸기 · 키보드 1~8 = 왼쪽부터 각 자리 · Enter 제출 · Backspace 모두 0</p>
      <p role="status" data-status>시작을 누르면 시간이 흘러요.</p>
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

  let bits = Array(8).fill(0);
  const bitButtons = PLACES.map((place,index) => {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = 'binary-bit';
    node.innerHTML = `<small>${place}</small><b>0</b>`;
    node.onclick = () => toggle(index);
    bitsBox.append(node);
    return node;
  });

  let state = 'idle', round = 0, score = 0, correct = 0, target = 0, startedAt = 0, totalTime = 0;
  let used = new Set(), timer = 0, nextTimer = 0;

  function drawBits(reveal) {
    bitButtons.forEach((node,index) => {
      node.querySelector('b').textContent = bits[index];
      node.classList.toggle('on',bits[index] === 1);
      node.classList.toggle('should',Boolean(reveal) && reveal[index] === '1');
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
    bits = Array(8).fill(0);
    state = 'asking';
    startedAt = performance.now();
    $('[data-target]').textContent = target;
    status.textContent = `${target}을(를) 이진수로 바꿔 보세요.`;
    submit.disabled = false;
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
    if (value === target) {
      const gained = BASE + Math.round(BONUS * Math.max(0,1 - spent/1000/BONUS_TIME));
      score += gained;
      correct++;
      status.textContent = `정답! ${seconds(spent)}초 · +${gained}점`;
      drawBits();
    } else {
      status.textContent = `아쉬워요. ${target} = ${toBits(target)} (입력한 값은 ${value})`;
      drawBits(toBits(target));
    }
    hud();
    nextTimer = setTimeout(() => {
      round++;
      if (round < BINARY_ROUNDS) ask(); else finish();
    },value === target ? 800 : 2000);
  }
  function finish() {
    state = 'done';
    clearInterval(timer);
    const passed = score >= BINARY_PASS;
    status.textContent = `끝! ${score.toLocaleString('ko-KR')}점 · 정답 ${correct}/${BINARY_ROUNDS} · 평균 ${seconds(totalTime/BINARY_ROUNDS)}초 · `
      + (passed ? '이수 기준 통과!' : `이수까지 ${(BINARY_PASS-score).toLocaleString('ko-KR')}점 부족해요. 다시 도전!`);
    $('[data-target]').textContent = '✓';
    start.textContent = '다시 하기';
    start.focus();
    hud();
    drawBits();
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
  body.addEventListener('keydown',event => {
    if (state !== 'asking' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (/^Digit[1-8]$/.test(event.code)) { event.preventDefault(); toggle(Number(event.code.slice(5))-1); }
    else if (event.key === 'Enter') { event.preventDefault(); answer(); }
    else if (event.key === 'Backspace') { event.preventDefault(); bits = Array(8).fill(0); drawBits(); }
  },{signal}); // body는 창을 닫아도 남아 있어 직접 정리해야 합니다.
  signal.addEventListener('abort',() => { clearInterval(timer); clearTimeout(nextTimer); },{once:true});
  hud();
  drawBits();
}
