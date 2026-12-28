// 플래피 비행: 한 번 부딪히면 끝. 장애물을 많이 지날수록 조금씩 빨라집니다.
import {button,element} from './ui.js';

export const FLIGHT_GOAL = 5;
const WIDTH = 440;
const HEIGHT = 270;
const GAP = 130;
const SPEED = 112;
const SPEED_UP = 1.2;     // 장애물 하나를 지날 때마다 빨라지는 정도
const SPEED_MAX = 160;
const WALL = 34;
const PLANE_X = 75;
const HALF = 10;
const MILESTONE = 5;      // 이 개수를 지날 때마다 효과
const REST = 500;         // 끝난 직후 누르던 손에 바로 다시 시작되는 것을 막는 시간(ms)
const CHARACTERS = [['🛸','UFO'],['🐤','병아리'],['🐱','고양이'],['🐶','강아지'],['🐸','개구리'],['👻','유령'],['🚀','로켓'],['🐝','꿀벌']];
const SKIES = ['#e6ebff','#ffeede','#e2f6e9','#f3e6ff','#fff5cc','#ffe3ea'];
const COLORS = ['#243fce','#ffda58','#e23b62','#35a06f','#ff8d5c'];
const clamp = (value,min,max) => Math.min(max,Math.max(min,value));
let character = CHARACTERS[0][0]; // 창을 닫았다 열어도 고른 캐릭터가 남습니다.

export function flight({body,save,signal,complete}) {
  body.innerHTML = `<div class="stack flight">
    <div class="flight-pick" role="group" aria-label="캐릭터"></div>
    <div class="flight-stage"><canvas width="${WIDTH}" height="${HEIGHT}" tabindex="0" aria-label="플래피 비행 게임 화면"></canvas></div>
    <p class="big-line" role="status">Space · 터치</p>
    <div class="row flight-controls"><button type="button" class="blue">시작</button><span class="muted">최고 <b data-best>0</b></span></div>
  </div>`;
  const canvas = body.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const start = body.querySelector('.flight-controls button');
  const status = body.querySelector('[role=status]');
  const bestLabel = body.querySelector('[data-best]');
  const pick = body.querySelector('.flight-pick');
  let y,v,walls,score,last,lastGap,sparks = [],popup = null,best = 0,running = false,over = false,endedAt = -REST,frame = 0;

  for (const [face,name] of CHARACTERS) {
    const choice = button(face,() => {
      character = face;
      for (const node of pick.children) node.setAttribute('aria-pressed',String(node === choice));
      if (!running) draw();
      canvas.focus({preventScroll:true});
    });
    choice.setAttribute('aria-label',name);
    choice.setAttribute('aria-pressed',String(face === character));
    pick.append(choice);
  }

  function draw(now = performance.now()) {
    ctx.fillStyle = SKIES[Math.floor(score/MILESTONE) % SKIES.length];
    ctx.fillRect(0,0,WIDTH,HEIGHT);
    ctx.strokeStyle = '#2438a01c';
    for (let x=0;x<WIDTH;x+=22) {
      ctx.beginPath(); ctx.moveTo(x,0); ctx.lineTo(x,HEIGHT); ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#18213824';
    ctx.font = '700 96px "Space Mono",monospace';
    ctx.fillText(String(score),WIDTH/2,HEIGHT/2);
    ctx.fillStyle = '#253dcb';
    for (const {x,gap} of walls) {
      ctx.fillRect(x,0,WALL,gap);
      ctx.fillRect(x,gap+GAP,WALL,HEIGHT-gap-GAP);
    }
    for (const spark of sparks) {
      ctx.globalAlpha = Math.max(0,spark.life);
      ctx.fillStyle = spark.color;
      ctx.fillRect(spark.x-3,spark.y-3,6,6);
    }
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.translate(PLANE_X,y);
    ctx.rotate(over ? Math.PI/2 : clamp(v/700,-.35,.5));
    ctx.fillStyle = '#182138';
    ctx.font = '27px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    ctx.fillText(character,0,1);
    ctx.restore();
    if (popup && now < popup.until) {
      const age = 1-(popup.until-now)/900;
      ctx.globalAlpha = Math.min(1,(1-age)*2);
      ctx.fillStyle = '#e23b62';
      ctx.font = `900 ${34+age*26}px "Noto Sans KR",sans-serif`;
      ctx.fillText(popup.text,WIDTH/2,62-age*14);
      ctx.globalAlpha = 1;
    }
  }

  function celebrate(now) {
    popup = {text:`${score}개 돌파!`,until:now+900};
    for (let i=0;i<36;i++) {
      const angle = Math.random()*Math.PI*2, power = 60+Math.random()*150;
      sparks.push({x:PLANE_X,y,vx:Math.cos(angle)*power,vy:Math.sin(angle)*power,life:1,color:COLORS[i % COLORS.length]});
    }
  }

  function end() {
    running = false;
    over = true;
    endedAt = performance.now();
    best = Math.max(best,score);
    bestLabel.textContent = best;
    status.textContent = `${score}개`;
    start.textContent = '다시 하기';
    if (score > 0) void save('flight',score);
    if (score >= FLIGHT_GOAL) complete(); // 날고 있을 때 화면을 가리지 않도록 끝난 뒤에 완료합니다.
  }

  function tick(now) {
    if (!running) return;
    const dt = Math.min(.034,(now-last)/1000);
    last = now;
    v += 650*dt;
    y += v*dt;
    if (!walls.length || walls.at(-1).x < WIDTH-168) {
      lastGap = clamp(lastGap + Math.random()*64-32,20,HEIGHT-GAP-20);
      walls.push({x:WIDTH,gap:lastGap});
    }
    const speed = Math.min(SPEED_MAX,SPEED+score*SPEED_UP);
    let hit = y < HALF || y > HEIGHT-HALF;
    for (const wall of walls) {
      wall.x -= speed*dt;
      if (wall.x < PLANE_X+HALF && wall.x+WALL > PLANE_X-HALF && (y-HALF < wall.gap || y+HALF > wall.gap+GAP)) hit = true;
      if (!wall.passed && wall.x+WALL <= PLANE_X-HALF) {
        wall.passed = true;
        score++;
        status.textContent = `${score}개`;
        if (score % MILESTONE === 0) celebrate(now);
      }
    }
    walls = walls.filter(wall => wall.x > -WALL);
    for (const spark of sparks) {
      spark.x += spark.vx*dt;
      spark.y += spark.vy*dt;
      spark.life -= dt*1.3;
    }
    sparks = sparks.filter(spark => spark.life > 0);
    if (hit) { y = clamp(y,HALF,HEIGHT-HALF); end(); }
    draw(now);
    if (running) frame = requestAnimationFrame(tick);
  }

  function reset() {
    y = HEIGHT/2; v = 0; walls = []; sparks = []; popup = null; score = 0; over = false; lastGap = (HEIGHT-GAP)/2;
  }
  function jump() {
    if (!running) {
      if (performance.now()-endedAt < REST) return;
      reset();
      last = performance.now();
      running = true;
      status.textContent = '0개';
      frame = requestAnimationFrame(tick);
    }
    v = -230;
  }
  start.onclick = () => { cancelAnimationFrame(frame); running = false; endedAt = -REST; canvas.focus({preventScroll:true}); jump(); };
  canvas.addEventListener('pointerdown',() => { canvas.focus({preventScroll:true}); jump(); });
  body.addEventListener('keydown',event => {
    if (event.code !== 'Space' || event.target.closest('button,input')) return;
    event.preventDefault();
    if (!event.repeat) jump();
  },{signal}); // body는 창을 닫아도 남아 있어 직접 정리해야 합니다.
  signal.addEventListener('abort',() => {
    cancelAnimationFrame(frame);
    if (running && score > 0) { // 도중에 나가도 지금까지의 점수는 남깁니다.
      void save('flight',score);
      if (score >= FLIGHT_GOAL) complete();
    }
    running = false;
  },{once:true});
  reset();
  draw();
  canvas.focus({preventScroll:true});
}
