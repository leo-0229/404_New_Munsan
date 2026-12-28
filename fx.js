// 축하 효과: 색종이, 큰 글자, 도장. 모두 화면 위에 겹쳐 그리고 클릭을 막지 않습니다.
import {element} from './ui.js';

const COLORS = ['#243fce','#ffda58','#e23b62','#35a06f','#ff8d5c','#9b6bff'];
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function confetti(host,{count = 120,duration = 2200} = {}) {
  if (calm()) return;
  const canvas = element('canvas',null,'fx-confetti');
  canvas.setAttribute('aria-hidden','true');
  const width = canvas.width = window.innerWidth;
  const height = canvas.height = window.innerHeight;
  const ctx = canvas.getContext('2d');
  // 양쪽 아래에서 가운데로 쏘아 올립니다.
  const pieces = Array.from({length:count},(_,i) => {
    const left = i % 2 === 0;
    return {
      x:left ? 0 : width, y:height*.75,
      vx:(left ? 1 : -1) * width*(.25+Math.random()*.6), vy:-height*(.7+Math.random()*.7),
      size:6+Math.random()*8, spin:Math.random()*6, speed:(Math.random()-.5)*14,
      color:COLORS[i % COLORS.length]
    };
  });
  host.append(canvas);
  const start = performance.now();
  let last = start;
  function frame(now) {
    const dt = Math.min(.04,(now-last)/1000);
    last = now;
    ctx.clearRect(0,0,width,height);
    ctx.globalAlpha = Math.min(1,Math.max(0,(duration-(now-start))/500));
    for (const piece of pieces) {
      piece.vy += height*1.5*dt;
      piece.vx *= 1-1.4*dt;
      piece.x += piece.vx*dt;
      piece.y += piece.vy*dt;
      piece.spin += piece.speed*dt;
      ctx.save();
      ctx.translate(piece.x,piece.y);
      ctx.rotate(piece.spin);
      ctx.fillStyle = piece.color;
      ctx.fillRect(-piece.size/2,-piece.size*.3,piece.size,piece.size*.6);
      ctx.restore();
    }
    if (now-start < duration && canvas.isConnected) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}

// 창을 새로 열 때 남은 효과를 치웁니다.
let epoch = 0, busyUntil = 0;
export function clearEffects(host) {
  epoch++;
  busyUntil = 0;
  for (const effect of host.querySelectorAll('.fx-confetti,.fx-banner,.fx-stamp')) effect.remove();
}

// 화면 가운데에 잠깐 뜨는 큰 글자. 앞의 글자가 떠 있으면 사라진 뒤에 이어서 띄웁니다.
export function banner(host,big,small,{duration = 1900,grand = false,playing = false} = {}) {
  const now = performance.now();
  if (now < busyUntil) {
    const mine = epoch;
    setTimeout(() => { if (mine === epoch) banner(host,big,small,{duration,grand,playing}); },busyUntil-now);
    return;
  }
  busyUntil = now+duration;
  const box = element('div',null,'fx-banner' + (grand ? ' grand' : '') + (playing ? ' playing' : ''));
  box.setAttribute('aria-hidden','true'); // 같은 내용을 아래 완료 칸이 읽어 줍니다.
  box.append(element('strong',big));
  if (small) box.append(element('span',small));
  box.style.animationDuration = duration + 'ms';
  host.append(box);
  setTimeout(() => box.remove(),duration);
}

// 여권 도장 쾅
export function stamp(host,label) {
  const box = element('div',null,'fx-stamp');
  box.setAttribute('aria-hidden','true');
  const mark = element('span');
  mark.append(element('small','404 ROOM'),element('b',label),element('small','체험 완료'));
  box.append(mark);
  host.append(box);
  return new Promise(resolve => setTimeout(() => { box.remove(); resolve(); },calm() ? 500 : 1150));
}
