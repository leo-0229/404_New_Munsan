// 빔프로젝터용 방명록 트리. 한 번 로그인해 켜 두면 새 이름을 스스로 불러옵니다.
import {forgetAdmin,readAdmin,saveAdmin,watchAdmin} from './admin-session.js';
import {client,connectionHint,request} from './db.js';

const $ = selector => document.querySelector(selector);
const REFRESH_MS = 8000;
const TURN_MS = 6000;      // 이름표를 바꾸는 간격
const TURN_COUNT = 7;      // 한 번에 바꾸는 이름표 수
const WELCOME_MS = 4500;
const WELCOME_MAX = 8;     // 차례를 기다리는 환영 인사 수
const CENTER = 1000;
const COLORS = ['#e5484d','#f2a33a','#3f6df0','#a45be0','#1da0a8','#e5629b'];
const LIGHTS = ['#ffda58','#ff8a7a','#9fd0ff','#ffc0e0','#fff6d6'];
// 가지 네 층: [위 y, 아래 y, 위 반폭, 아래 반폭, 색]
const TIERS = [[100,300,12,205,'#2f8a5f'],[235,480,80,315,'#28795a'],[405,650,160,410,'#226b50'],[575,810,240,500,'#1c5c46']];
const ROWS = [[192,1],[277,2],[364,3],[452,4],[542,5],[632,6],[722,7]];
const SLOTS = ROWS.flatMap(([y,count]) => Array.from({length:count},(_,index) => ({x:CENTER+(index-(count-1)/2)*126,y})));

let admin = null, timer = 0, ready = false, welcoming = false, cursor = 0, turn = 0;
let guests = [];
const slots = SLOTS.map(() => null);   // {id,node}
const arrivals = [];

function svg(tag,attrs = {},text) {
  const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
  if (text != null) node.textContent = text;
  return node;
}
// 같은 사람은 늘 같은 자리와 색을 갖도록 id로 만든 난수
function randomOf(id) {
  let seed = 2166136261;
  for (const letter of String(id)) seed = Math.imul(seed ^ letter.charCodeAt(0),16777619);
  return () => {
    seed = Math.imul(seed ^ (seed >>> 15),2246822507) + 0x9e3779b9 | 0;
    return ((seed ^ (seed >>> 13)) >>> 0) / 4294967296;
  };
}

function drawScene() {
  for (const [top,bottom,narrow,wide,color] of [...TIERS].reverse()) {
    const steps = Math.round(wide / 55);
    const width = 2*wide / steps;
    let edge = `M${CENTER-narrow} ${top}L${CENTER-wide} ${bottom}`;
    for (let index = 0; index < steps; index++) edge += `q${width/2} 34 ${width} 0`;
    $('#branches').append(svg('path',{class:'branch',d:edge+`L${CENTER+narrow} ${top}Z`,fill:color}));
  }
  const random = randomOf('snow');
  for (let index = 0; index < 60; index++) {
    const flake = svg('circle',{class:'flake',cx:-300+random()*2200,cy:0,r:2+random()*3.5,opacity:.35+random()*.5});
    const seconds = 14 + random()*16;
    flake.style.animationDuration = seconds + 's';
    flake.style.animationDelay = -random()*seconds + 's';
    $('#snow').append(flake);
  }
}

function lightOf(guest) {
  const random = randomOf(guest.id);
  // 넓은 아래쪽 가지에 더 많이 달리도록 넓이에 맞춰 층을 고릅니다.
  const pick = random();
  const [top,bottom,narrow,wide] = TIERS[pick < .14 ? 0 : pick < .36 ? 1 : pick < .64 ? 2 : 3];
  const depth = Math.sqrt(.04 + random()*.9);
  const half = (narrow + (wide-narrow)*depth)*.93;
  const light = svg('circle',{class:'light',cx:CENTER+(random()*2-1)*half,cy:top+(bottom-top)*depth,r:4.5+random()*2.5,fill:LIGHTS[Math.floor(random()*LIGHTS.length)]});
  light.dataset.id = guest.id;
  light.style.animationDelay = -random()*3.2 + 's';
  return light;
}

function hang(index,guest) {
  const old = slots[index];
  if (old) { old.node.classList.remove('on'); setTimeout(() => old.node.parentNode?.remove(),650); }
  slots[index] = null;
  if (!guest) return;
  const {x,y} = SLOTS[index];
  const letters = Array.from(guest.name);
  const name = letters.length > 7 ? letters.slice(0,6).join('') + '…' : guest.name;
  const size = Math.min(25,104 / Math.max(3,Array.from(name).length));
  const width = Math.min(120,Array.from(name).length*size + 18);
  const place = svg('g',{transform:`translate(${x} ${y})`});
  const node = svg('g',{class:'ornament'});
  const color = COLORS[Math.floor(randomOf(guest.id)()*COLORS.length)];
  node.append(svg('circle',{r:26,cy:-10,fill:color}),svg('text',{class:'face',y:-9},guest.avatar || '🎁'),
    svg('rect',{x:-width/2,y:17,width,height:32,rx:16}),svg('text',{class:'name',y:33+size*.36,'font-size':size},name));
  place.append(node);
  $('#names').append(place);
  slots[index] = {id:guest.id,node};
  requestAnimationFrame(() => requestAnimationFrame(() => node.classList.add('on')));
}

const shown = () => new Set(slots.filter(Boolean).map(slot => slot.id));
// 아직 안 걸린 사람을 돌아가며 한 명씩 고릅니다.
function nextGuest() {
  const onTree = shown();
  for (let step = 0; step < guests.length; step++) {
    const guest = guests[cursor++ % guests.length];
    if (!onTree.has(guest.id) && !arrivals.includes(guest)) return guest;
  }
  return null;
}
function fill() {
  slots.forEach((slot,index) => { if (!slot) { const guest = nextGuest(); if (guest) hang(index,guest); } });
}
function rotate() {
  if (!welcoming && guests.length > SLOTS.length) {
    for (let count = 0; count < TURN_COUNT; count++) {
      const guest = nextGuest();
      if (guest) hang(turn = (turn + 5) % SLOTS.length,guest);
    }
  }
  setTimeout(rotate,TURN_MS);
}

function welcome() {
  if (welcoming || !arrivals.length) return;
  welcoming = true;
  const guest = arrivals[0];
  $('#welcome-face').textContent = guest.avatar || '🎁';
  $('#welcome-name').textContent = guest.name + '님';
  $('#welcome').hidden = false;
  setTimeout(() => {
    $('#welcome').hidden = true;
    arrivals.shift();
    welcoming = false;
    if (guests.includes(guest)) {
      $('#lights').append(lightOf(guest));
      const empty = slots.indexOf(null);
      hang(empty >= 0 ? empty : turn = (turn + 5) % SLOTS.length,guest);
      const star = $('#star');
      star.classList.remove('shine');
      void star.getBoundingClientRect();
      star.classList.add('shine');
    }
    count();
    setTimeout(welcome,1200);
  },WELCOME_MS);
}

function count() { $('#count').textContent = (guests.length - arrivals.length).toLocaleString('ko-KR'); }

function update(list) {
  const known = new Map(guests.map(guest => [guest.id,guest]));
  const alive = new Set(list.map(guest => guest.id));
  const fresh = [];
  guests = list.map(guest => known.get(guest.id) ?? (fresh.push(guest),guest));
  // 관리자가 지운 이름은 바로 내립니다.
  for (const light of document.querySelectorAll('.light')) if (!alive.has(light.dataset.id)) light.remove();
  slots.forEach((slot,index) => { if (slot && !alive.has(slot.id)) hang(index,null); });
  for (let index = arrivals.length-1; index >= (welcoming ? 1 : 0); index--) if (!alive.has(arrivals[index].id)) arrivals.splice(index,1);
  if (ready) {
    arrivals.push(...fresh);
    // 연결이 끊겼다 이어져 한꺼번에 들어오면 마지막 몇 명만 환영하고 나머지는 바로 겁니다.
    if (arrivals.length > WELCOME_MAX) $('#lights').append(...arrivals.splice(1,arrivals.length-WELCOME_MAX).map(lightOf));
  }
  else $('#lights').append(...fresh.map(lightOf));
  ready = true;
  count();
  fill();
  welcome();
}

function askLogin(open) {
  $('#login').hidden = !open;
  $('#full').hidden = open || Boolean(document.fullscreenElement);
  if (open) $('#login input').focus();
}

async function load() {
  clearTimeout(timer);
  if (!admin) return;
  try {
    update(await request('desk',{action:'guests'},admin));
    $('#notice').textContent = '';
  } catch (error) {
    if (error.expired) {
      forgetAdmin(admin);
      admin = readAdmin();
      if (admin) { timer = setTimeout(load,500); return; }
      $('#login-status').textContent = '로그인이 끝났어요. 다시 로그인해 주세요.';
      askLogin(true);
      return;
    }
    // 연결이 끊겨도 트리는 그대로 두고 계속 다시 시도합니다.
    $('#notice').textContent = error.message.includes('지원하지 않는') ? 'Supabase에서 snacks.sql을 다시 실행해 주세요.' : '연결을 다시 시도하는 중…';
  }
  timer = setTimeout(load,REFRESH_MS);
}

// 켜 둔 화면이 저절로 꺼지지 않게 합니다. (지원하는 브라우저만)
async function stayAwake() {
  try { if (!document.hidden) await navigator.wakeLock?.request('screen'); } catch { /* 절전 설정은 PC에서 끕니다. */ }
}

$('#login').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  $('#login-status').textContent = '확인 중…';
  try {
    admin = await request('admin_login',Object.fromEntries(new FormData(form)));
    saveAdmin(admin);
    form.reset();
    $('#login-status').textContent = '';
    askLogin(false);
    void stayAwake();
    await load();
  } catch (error) { $('#login-status').textContent = error.message; }
};
$('#full').onclick = () => document.documentElement.requestFullscreen?.().catch(() => {});
document.addEventListener('fullscreenchange',() => { $('#full').hidden = Boolean(document.fullscreenElement) || !$('#login').hidden; });
document.addEventListener('visibilitychange',() => { if (!document.hidden && admin) { void stayAwake(); void load(); } });
let idleTimer = 0;
function active() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.add('idle'),3000);
}
for (const type of ['pointermove','keydown']) window.addEventListener(type,active);

drawScene();
active();
setTimeout(rotate,TURN_MS);
if (!client) $('#notice').textContent = connectionHint;
else {
  admin = readAdmin();
  watchAdmin(next => {
    if (next?.token === admin?.token) return;
    admin = next;
    askLogin(!admin);
    void load();
  });
  askLogin(!admin);
  void load();
}
