// 10초 맞추기: 시계를 보지 않고 10초에 멈추는 게임. 1/1000초까지 재고, 10초와의 차이가 작을수록 높은 순위입니다.
import {element} from './ui.js';
import {confetti} from './fx.js';

const GOAL = 10000;             // ms
export const TEN_PASS = 1000;   // 오차가 이 안이면 체험 완료(ms)
const IGNORE = 300;             // 시작하자마자 두 번 눌린 것은 무시(ms)
const HOLD = 700;               // 멈춘 직후 또 눌려서 결과가 사라지는 것을 막는 시간(ms)
const LIMIT = 60000;            // 멈추지 않으면 자동으로 끝내는 시간(ms)
const KEEP = 5;

const show = value => (value / 1000).toFixed(3);

export function ten({body,signal,save,complete}) {
  body.innerHTML = `<div class="ten stack">
    <p class="ten-time" data-time>10.000</p>
    <p class="big-line" role="status" data-status>10.000 = 페레로로쉐</p>
    <button type="button" class="blue ten-button" data-press>시작</button>
    <div data-history hidden><p class="muted">최고 오차 <b data-best></b>초</p><ol class="ten-history"></ol></div>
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
    time.classList.remove('perfect');
    status.textContent = '…';
    press.textContent = '멈추기';
    press.classList.add('running');
    limit = setTimeout(() => {
      idle();
      time.textContent = '60+';
      status.textContent = '시간 초과';
    },LIMIT);
  }
  function stop(now) {
    const value = Math.round(now - startedAt);
    if (value < IGNORE) return;
    idle();
    stoppedAt = now;
    const gap = Math.abs(value - GOAL);
    time.textContent = show(value);
    status.textContent = gap ? `${value < GOAL ? '−' : '+'}${show(gap)}` : '완벽!';
    if (!gap) {
      time.classList.add('perfect');
      confetti(body.closest('dialog') ?? document.body,{count:220,duration:3200});
    }
    if (best === null || gap < best) {
      best = gap;
      void save('ten',gap);
    }
    if (gap <= TEN_PASS) complete();
    tries.unshift(value);
    tries.length = Math.min(tries.length,KEEP);
    $('[data-history]').hidden = false;
    $('[data-best]').textContent = show(best);
    $('.ten-history').replaceChildren(...tries.map(item => element('li',show(item))));
  }
  const toggle = now => startedAt === null ? start(now) : stop(now);

  // 손을 떼는 순간이 아니라 누르는 순간을 잽니다. 키보드와 화면 낭독기는 click(detail 0)으로 들어옵니다.
  press.addEventListener('pointerdown',event => { if (event.button === 0) toggle(event.timeStamp); });
  press.addEventListener('click',event => { if (event.detail === 0) toggle(event.timeStamp); });
  press.addEventListener('keydown',event => { if (event.repeat) event.preventDefault(); });
  signal.addEventListener('abort',() => clearTimeout(limit),{once:true});
  press.focus();
}
