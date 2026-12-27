import {schoolDay,SCHOOL_STAGES,SCHOOL_TARGET} from './school-day.js';
import {typing,TYPING_PASS,TYPING_ROWS} from './typing.js';
import {stats,POKER_GOAL,DICE_GOAL} from './statistics.js';
import {quiz,QUIZ_TOTAL,QUIZ_PASS} from './ai-quiz.js';
import {tetris,TETRIS_GOAL} from './tetris.js';
import {binary,BINARY_ROUNDS,BINARY_PASS} from './binary.js';
import {ten} from './ten.js';

const FLIGHT_GOAL = 5;

export const games = [
  ['typing','⌨','타자 연습',`한 쪽(${TYPING_ROWS}줄)을 정확도 ${TYPING_PASS}% 이상으로 입력`,'#e8e9ff'],
  ['quiz','AI','AI 용어 퀴즈',`${QUIZ_TOTAL}문제 중 ${QUIZ_PASS}문제 이상 정답`,'#e4f4de'],
  ['portfolio','▣','문정동 포트폴리오','포트폴리오 하나 이상에 별점과 한 줄 피드백 남기기','#fff6d6'],
  ['flight','▲','플래피 비행',`하트 3개로 시작해 장애물 ${FLIGHT_GOAL}개 통과 · 하늘의 하트를 먹으면 +1`,'#fff0bd'],
  ['chance','◇','문산의 하루',`${SCHOOL_STAGES}번 선택 후 체력·준비·관계 중 두 항목 ${SCHOOL_TARGET}점 이상`,'#ffeadb'],
  ['stats','∑','통계 시뮬레이션',`포커 ${POKER_GOAL.toLocaleString('ko-KR')}패, 주사위 ${DICE_GOAL}회, 로또 1등 중 하나`,'#f1e6ff'],
  ['omok','◐','1:1 오목','한 PC 또는 온라인에서 한 판 완료','#dcf1ef'],
  ['tetris','▦','블록 드롭',`가로줄을 채워 블록 ${TETRIS_GOAL}줄 지우기`,'#e1ecff'],
  ['hex','⬢','1:1 헥스','한 PC 또는 온라인에서 한 판 완료','#ffe3e0'],
  ['binary','01','비트 러시',`이진수 변환 ${BINARY_ROUNDS}문제 · ${BINARY_PASS.toLocaleString('ko-KR')}점 이상 (빠르고 정확할수록 고득점)`,'#e0f5ff'],
  ['ten','10','10초 맞추기','시계를 보지 않고 10초에 딱 멈추기 · 그냥 즐기는 게임이라 랭킹과 이수에는 들어가지 않아요','#ffe9f3']
];
// 도장도 랭킹도 없는 게임
export const JUST_FOR_FUN = new Set(['ten']);

const WIDTH = 440;
const HEIGHT = 270;
const GAP = 136;
const SPEED = 108;
const LIFE = 3;
const MAX_LIFE = 5;
const HEART_CHANCE = .3;
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));

function flight({body,save,signal,complete}) {
  body.innerHTML = '<div class="stack"><p>스페이스바 또는 화면 터치로 드론을 띄우세요.</p><div class="row flight-hud"><span data-hearts></span><strong data-flight-score></strong></div><canvas width="440" height="270" tabindex="0" aria-label="플래피 비행 게임 화면"></canvas><p role="status">시작할 준비가 됐어요.</p><div class="row"><button class="blue">시작 / 다시 하기</button><button disabled>점수 저장</button></div></div>';
  const canvas = body.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const [start,record] = body.querySelectorAll('button');
  const status = body.querySelector('[role=status]');
  const hearts = body.querySelector('[data-hearts]');
  const scoreLabel = body.querySelector('[data-flight-score]');
  let y,v,walls,pickups = [],score,lives,last,lastGap,protectedUntil,running = false,frame = 0,version = 0;

  function hud() {
    hearts.textContent = '♥'.repeat(lives) + '♡'.repeat(Math.max(0,LIFE-lives));
    hearts.setAttribute('aria-label',`하트 ${lives}개 (최대 ${MAX_LIFE}개)`);
    scoreLabel.textContent = `${score} / ${FLIGHT_GOAL}개 통과`;
  }

  function draw(now = 0) {
    ctx.fillStyle = '#e6ebff';
    ctx.fillRect(0,0,WIDTH,HEIGHT);
    ctx.strokeStyle = '#c1caed';
    for (let x=0;x<WIDTH;x+=22) {
      ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,HEIGHT); ctx.stroke();
    }
    ctx.fillStyle = '#253dcb';
    for (const {x,gap} of walls) {
      ctx.fillRect(x,0,34,gap);
      ctx.fillRect(x,gap+GAP,34,HEIGHT-gap-GAP);
    }
    for (const item of pickups) drawHeart(item.x,item.y,now);
    ctx.save();
    if (now < protectedUntil) ctx.globalAlpha = Math.floor(now/100)%2 ? .55 : .9;
    ctx.fillStyle = '#182138';
    ctx.fillRect(63,y-10,24,20);
    ctx.fillStyle = '#ffda58';
    ctx.fillRect(66,y-7,18,14);
    ctx.restore();
  }

  function drawHeart(x,y,now) {
    const s = 1 + Math.sin(now/160)*.08;
    ctx.save();
    ctx.translate(x,y);
    ctx.scale(s,s);
    ctx.fillStyle = '#e23b62';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0,7);
    ctx.bezierCurveTo(-13,-2,-8,-13,0,-6);
    ctx.bezierCurveTo(8,-13,13,-2,0,7);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function end() {
    running = false;
    status.textContent = `비행 종료 · ${score}점`;
    record.disabled = false;
  }
  function damage(now,wall) {
    if (now < protectedUntil) return;
    lives--;
    hud();
    if (!lives) { end(); return; }
    protectedUntil = now+1600;
    y = wall ? wall.gap+GAP/2 : HEIGHT/2;
    v = 0;
    status.textContent = `하트가 줄었어요. ${lives}개 남음 · 잠시 충돌 보호 중`;
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min(.034,(now-last)/1000);
    if (last < protectedUntil && now >= protectedUntil) status.textContent = '비행 중';
    last = now;
    v += 650*dt;
    y += v*dt;
    if (!walls.length || walls.at(-1).x < WIDTH-168) {
      lastGap = clamp(lastGap + Math.random()*60-30,22,HEIGHT-GAP-22);
      walls.push({x:WIDTH,gap:lastGap});
      // 하트는 두 장애물 사이 빈 하늘에 가끔 나타납니다.
      if (walls.length > 1 && Math.random() < HEART_CHANCE) {
        pickups.push({x:WIDTH+101,y:clamp(lastGap+GAP/2+Math.random()*50-25,24,HEIGHT-24)});
      }
    }
    for (const item of pickups) {
      item.x -= SPEED*dt;
      if (!item.taken && Math.abs(item.x-75) < 20 && Math.abs(item.y-y) < 20) {
        item.taken = true;
        if (lives < MAX_LIFE) {
          lives++;
          hud();
          status.textContent = `하트 획득! ${lives}개`;
        } else status.textContent = `하트가 가득 찼어요 (${MAX_LIFE}개)`;
      }
    }
    pickups = pickups.filter(item => !item.taken && item.x > -20);
    for (const wall of walls) {
      wall.x -= SPEED*dt;
      const overlap = wall.x < 87 && wall.x+34 > 63;
      if (overlap && (y-10 < wall.gap || y+10 > wall.gap+GAP)) {
        wall.hit = true;
        damage(now,wall);
      }
      if (!wall.passed && wall.x+34 <= 63) {
        wall.passed = true;
        if (!wall.hit) {
          score++;
          hud();
          if (score === FLIGHT_GOAL) complete();
        }
      }
    }
    walls = walls.filter(wall=>wall.x > -34);
    if (running && (y < 10 || y > HEIGHT-10)) {
      damage(now,null);
      y = clamp(y,10,HEIGHT-10);
      if ((y === 10 && v < 0) || (y === HEIGHT-10 && v > 0)) v = 0;
    }
    draw(now);
    if (running) frame = requestAnimationFrame(tick);
  }

  function reset() {
    version++;
    y=HEIGHT/2; v=0; walls=[]; pickups=[]; score=0; lives=LIFE; lastGap=(HEIGHT-GAP)/2; protectedUntil=0;
    hud();
  }
  function jump() {
    if (!running) {
      reset();
      last = performance.now();
      running = true;
      record.disabled = true;
      status.textContent = '비행 중';
      frame = requestAnimationFrame(tick);
    }
    v = -230;
  }
  start.onclick = () => { cancelAnimationFrame(frame); running = false; canvas.focus(); jump(); };
  canvas.addEventListener('pointerdown',() => { canvas.focus(); jump(); });
  body.addEventListener('keydown',event => {
    if (event.code !== 'Space' || event.target.closest('button,input')) return;
    event.preventDefault();
    if (!event.repeat) jump();
  },{signal}); // body는 창을 닫아도 남아 있어 직접 정리해야 합니다.
  record.onclick = async () => {
    const attempt = version;
    record.disabled = true;
    const saved = await save('flight',score);
    if (!signal.aborted && attempt === version && !running) record.disabled = saved;
  };
  signal.addEventListener('abort',() => cancelAnimationFrame(frame),{once:true});
  reset();
  draw();
}

const implementations = {typing,flight,chance:schoolDay,quiz,stats,tetris,binary,ten};
export function launchGame(id,context) {
  implementations[id](context);
}
