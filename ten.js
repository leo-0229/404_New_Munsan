// 10초 맞추기: 시계를 보지 않고 10초에 멈추는 게임. 랭킹에도 체험 완료에도 넣지 않습니다.
const GOAL = 1000;       // 1/100초 단위
const IGNORE = 300;      // 시작하자마자 두 번 눌린 것은 무시(ms)
const HOLD = 700;        // 멈춘 직후 또 눌려서 결과가 사라지는 것을 막는 시간(ms)
const LIMIT = 60000;     // 멈추지 않으면 자동으로 끝내는 시간(ms)
const KEEP = 5;

const show = value => (value / 100).toFixed(2);

function comment(gap) {
  if (gap === 0) return '완벽해요! 정확히 10초예요.';
  if (gap <= 10) return '거의 사람 시계네요!';
  if (gap <= 50) return '아주 가까워요!';
  if (gap <= 100) return '좋아요, 조금만 더!';
  return '다시 한번 속으로 세어 보세요.';
}

export function ten({body,signal}) {
  body.innerHTML = `<div class="ten stack">
    <p>시작을 누르고 속으로 10초를 세다가, 10초가 됐다 싶을 때 멈추세요. 시간은 멈춘 뒤에만 보여요.</p>
    <p class="ten-time" data-time>10.00</p>
    <p role="status" data-status>준비되면 시작을 누르세요.</p>
    <button type="button" class="blue ten-button" data-press>시작</button>
    <div data-history hidden><p class="muted" data-best></p><ol class="ten-history"></ol></div>
  </div>`;
  const $ = selector => body.querySelector(selector);
  const press = $('[data-press]');
  const time = $('[data-time]');
  const status = $('[data-status]');
  const tries = [];
  let startedAt = null, stoppedAt = -HOLD, limit = 0, best = null;

  function idle() {
    clearTimeout(limit);
    startedAt = null;
    press.textContent = '다시 하기';
    press.classList.remove('running');
  }
  function start(now) {
    if (now - stoppedAt < HOLD) return;
    startedAt = now;
    time.textContent = '?';
    status.textContent = '속으로 세는 중…';
    press.textContent = '멈추기';
    press.classList.add('running');
    limit = setTimeout(() => {
      idle();
      status.textContent = '1분이 지나서 멈췄어요. 다시 해 보세요.';
    },LIMIT);
  }
  function stop(now) {
    const spent = now - startedAt;
    if (spent < IGNORE) return;
    idle();
    stoppedAt = now;
    const value = Math.round(spent / 10);
    const gap = Math.abs(value - GOAL);
    time.textContent = show(value);
    status.textContent = (gap ? `${show(gap)}초 ${value < GOAL ? '빨랐어요' : '늦었어요'}. ` : '') + comment(gap);
    if (best === null || gap < best) best = gap;
    tries.unshift(value);
    tries.length = Math.min(tries.length,KEEP);
    $('[data-history]').hidden = false;
    $('[data-best]').textContent = `이번에 가장 가까운 기록: ${show(best)}초 차이`;
    $('.ten-history').replaceChildren(...tries.map(item => {
      const row = document.createElement('li');
      row.textContent = `${show(item)}초`;
      return row;
    }));
  }
  const toggle = now => startedAt === null ? start(now) : stop(now);

  // 손을 떼는 순간이 아니라 누르는 순간을 잽니다. 키보드와 화면 낭독기는 click(detail 0)으로 들어옵니다.
  press.addEventListener('pointerdown',event => { if (event.button === 0) toggle(performance.now()); });
  press.addEventListener('click',event => { if (event.detail === 0) toggle(performance.now()); });
  press.addEventListener('keydown',event => { if (event.repeat) event.preventDefault(); });
  signal.addEventListener('abort',() => clearTimeout(limit),{once:true});
  press.focus();
}
