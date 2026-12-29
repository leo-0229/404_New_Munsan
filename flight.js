// 플래피 비행: 한 번 부딪히면 끝. 장애물을 지날 때마다 같은 비율로 빨라져, 뒤로 갈수록 확 빨라집니다.
import {button,element} from './ui.js';

export const FLIGHT_GOAL = 5;
const WIDTH = 440;
const HEIGHT = 270;
const GAP = 130;
const SPEED = 112;
const SPEED_UP = 1.04;    // 장애물 하나를 지날 때마다 곱하는 값 (10개 1.5배, 20개 2.2배, 30개 3.2배)
const SPEED_MAX = 420;    // 이보다 빠르면 사람이 피할 수 없습니다.
const WALL = 34;
const PLANE_X = 75;
const HALF = 10;
const MILESTONE = 5;      // 이 개수를 지날 때마다 효과
const REST = 500;         // 끝난 직후 누르던 손에 바로 다시 시작되는 것을 막는 시간(ms)
const CHARACTERS = [['🛸','UFO'],['🐤','병아리'],['🐱','고양이'],['🐶','강아지'],['🐸','개구리'],['👻','유령'],['🚀','로켓'],['🐝','꿀벌']];
// 5개를 지날 때마다 바뀌는 배경: 낮 → 노을 → 밤 → 새벽
const SCENES = [
  {sky:['#8fd0ff','#e8f7ff'],sun:'#ffe27a',sunY:52,far:'#a9cfe0',near:'#7fbf8d',cloud:'#ffffffd9',score:'#ffffffb3'},
  {sky:['#ff9a76','#ffe3b0'],sun:'#fff0b8',sunY:120,far:'#d98a7e',near:'#8a6a86',cloud:'#fff1e4bf',score:'#ffffffa6'},
  {sky:['#141b46','#3d4a8f'],sun:'#f4f1d6',sunY:50,far:'#2c376f',near:'#1c2550',cloud:'#8f9bd640',score:'#ffffff59',stars:true},
  {sky:['#7a7fd0','#ffd3dc'],sun:'#ffeec4',sunY:150,far:'#9c93c9',near:'#5f7fa0',cloud:'#ffffffa6',score:'#ffffff99'}
];
const STARS = Array.from({length:34},(_,i) => [(i*97)%WIDTH,(i*53)%150,i%3 ? 1.2 : 2]);
const CLOUDS = [[30,44,1],[190,78,.7],[330,34,.85],[470,96,.6]];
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
  let travel = 0; // 배경이 흘러간 거리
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

  // 멀리 있는 것일수록 천천히 흘러갑니다.
  function hills(color,base,height,wave,speed) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0,HEIGHT);
    for (let x=0;x<=WIDTH;x+=8) {
      const at = (x+travel*speed)/wave;
      ctx.lineTo(x,base-height*(.5+.32*Math.sin(at)+.18*Math.sin(at*2.3+1)));
    }
    ctx.lineTo(WIDTH,HEIGHT);
    ctx.fill();
  }
  function drawScene(scene) {
    const sky = ctx.createLinearGradient(0,0,0,HEIGHT);
    sky.addColorStop(0,scene.sky[0]);
    sky.addColorStop(1,scene.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0,0,WIDTH,HEIGHT);
    if (scene.stars) {
      ctx.fillStyle = '#fffbe0';
      for (const [x,top,size] of STARS) ctx.fillRect(x,top,size,size);
    }
    ctx.fillStyle = scene.sun;
    ctx.beginPath(); ctx.arc(355,scene.sunY,24,0,Math.PI*2); ctx.fill();
    ctx.fillStyle = scene.cloud;
    const span = WIDTH+160;
    for (const [from,top,size] of CLOUDS) {
      const x = ((from-travel*.22*size) % span + span) % span - 80;
      ctx.beginPath();
      for (const [dx,dy,r] of [[0,0,15],[17,-8,19],[37,-2,16],[52,3,11]]) {
        ctx.moveTo(x+(dx+r)*size,top+dy*size);
        ctx.arc(x+dx*size,top+dy*size,r*size,0,Math.PI*2);
      }
      ctx.fill();
    }
    hills(scene.far,HEIGHT-20,70,70,.12);
    hills(scene.near,HEIGHT+4,58,46,.32);
  }

  function draw(now = performance.now()) {
    const scene = SCENES[Math.floor(score/MILESTONE) % SCENES.length];
    drawScene(scene);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = scene.score;
    ctx.font = '700 96px "Space Mono",monospace';
    ctx.fillText(String(score),WIDTH/2,HEIGHT/2);
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffffd9';
    for (const {x,gap} of walls) for (const [top,height] of [[-4,gap+4],[gap+GAP,HEIGHT-gap-GAP+4]]) {
      ctx.fillStyle = '#253dcb';
      ctx.fillRect(x,top,WALL,height);
      ctx.fillStyle = '#ffffff38';
      ctx.fillRect(x+5,top,5,height);
      ctx.strokeRect(x,top,WALL,height);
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
    const result = score;
    if (score > 0) void save('flight',score).then(saved => {
      if (saved?.place && over) status.textContent = `${result}개 · 내 순위 ${saved.place}위`;
    });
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
    const speed = Math.min(SPEED_MAX,SPEED*SPEED_UP**score);
    travel += speed*dt;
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
  document.addEventListener('keydown',event => {
    if (event.code !== 'Space' || event.target.closest?.('button,input')) return;
    event.preventDefault();
    if (!event.repeat) jump();
  },{signal}); // 게임판 밖을 눌러 초점이 빠져도 듣도록 document에 답니다.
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
