import {client,connectionHint,request} from './db.js';
import {button,element} from './ui.js';
import {rewardText,STAMPS} from './passport.js';

const $ = selector => document.querySelector(selector);
const STORE = 'booth-desk-session';
const REFRESH_MS = 8000;
let admin = null;
let data = null;
let timer = 0;
let busy = false;
let toastTimer = 0;
let onlyPending = true;
let tab = 'treats';
let extra = null;

function report(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; },4000);
}

// 새로 고침해도 데스크가 닫히지 않도록 이 탭에만 세션을 보관합니다.
function remember(next) {
  admin = next;
  if (next) sessionStorage.setItem(STORE,JSON.stringify(next));
  else sessionStorage.removeItem(STORE);
  $('#desk-login').hidden = Boolean(admin);
  $('#desk-board').hidden = !admin;
  $('#desk-logout').hidden = !admin;
}

async function desk(action,args) {
  try {
    return await request('desk',{action,args},admin);
  } catch (error) {
    if (error.expired) { remember(null); report('세션이 끝났어요. 다시 로그인해 주세요.'); }
    throw error;
  }
}

async function load() {
  if (!admin) return;
  clearTimeout(timer);
  try {
    data = await desk('summary');
    if (tab !== 'treats' && !busy) extra = await desk(tab);
    render();
    $('#desk-updated').textContent = new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'}) + ' 갱신';
  } catch (error) {
    if (admin) $('#desk-updated').textContent = error.message;
  } finally {
    if (admin) timer = setTimeout(load,REFRESH_MS);
  }
}

function stat(label,value,note) {
  const box = element('div',null,'desk-stat');
  box.append(element('span',label),element('strong',value.toLocaleString('ko-KR')));
  if (note) box.append(element('small',note));
  return box;
}

function render() {
  const waiting = data.people.filter(person => person.pending).length;
  $('#desk-stats').replaceChildren(
    stat('현재 접속',data.online,'최근 75초 안에 움직인 학생'),
    stat('이수 대기 줄',waiting,'과자를 아직 안 받은 사람'),
    stat('체험 중',data.playing,'아직 이수 전'),
    stat('가입한 여권',data.accounts)
  );
  $('#desk-items').replaceChildren(...data.items.map(item => {
    const left = item.stock - item.granted;
    const box = element('div',null,'desk-item' + (left <= 0 ? ' empty' : left <= item.stock * .1 ? ' low' : ''));
    const head = element('div',null,'row');
    head.append(element('strong',item.label),element('span',left > 0 ? `남은 재고 ${left}개` : '재고 소진','desk-left'));
    const bar = element('i',null,'desk-bar');
    const fill = element('b');
    fill.style.width = `${Math.min(100,item.granted / Math.max(1,item.stock) * 100)}%`;
    bar.append(fill);
    const edit = button('재고 수정',async () => {
      const value = window.prompt(`${item.label} 전체 재고(개)`,String(item.stock));
      if (value == null) return;
      const stock = Number(value);
      if (!Number.isInteger(stock) || stock < 0) { report('0 이상의 정수로 입력해 주세요.'); return; }
      try { await desk('stock',{item:item.item,stock}); await load(); } catch (error) { report(error.message); }
    },'small');
    box.append(head,bar,element('p',`받을 사람 ${item.granted}개 · 건넨 것 ${item.handed}개 · 전체 ${item.stock}개`),edit);
    return box;
  }));
  for (const control of document.querySelectorAll('[data-tab]')) control.setAttribute('aria-pressed',String(control.dataset.tab === tab));
  $('#desk-pending').hidden = tab !== 'treats';
  $('#desk-list').hidden = tab !== 'treats';
  $('#desk-extra').hidden = tab === 'treats';
  if (tab === 'users') { renderUsers(); return; }
  if (tab === 'records') { renderRecords(); return; }
  const query = $('#desk-search').value.trim();
  const people = data.people.filter(person =>
    (!onlyPending || person.pending) && (!query || person.student_no.includes(query) || person.name.includes(query)));
  const list = $('#desk-list');
  if (!people.length) {
    list.replaceChildren(element('li',query ? '찾는 사람이 없어요.' : onlyPending ? '지금은 기다리는 사람이 없어요.' : '아직 과자를 받을 사람이 없어요.','desk-empty'));
    return;
  }
  list.replaceChildren(...people.map(person => {
    const item = element('li',null,person.pending ? 'pending' : 'handed');
    const face = element('span',person.avatar || '🙂','desk-face');
    face.setAttribute('aria-hidden','true');
    const who = element('div',null,'desk-who');
    who.append(element('strong',`${person.student_no} ${person.name}`),
      element('span',rewardText(person.rewards) + (person.revisit ? ' · 재방문' : ''),'desk-treats'),
      element('small',`체험 ${person.games}/${STAMPS.length} · ${person.rewards.map(reward => ({complete:'체험 이수',typing_best:'타자 부스 최고',flight_best:'비행 부스 최고'})[reward.kind]).join(' · ')}`,'muted'));
    const handedAt = person.rewards.map(reward => reward.handed_at).filter(Boolean).sort().at(-1);
    const action = person.pending
      ? button('건넸어요 ✓',() => hand(person,'hand'),'blue')
      : button(`${new Date(handedAt).toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit'})} 지급 · 되돌리기`,() => hand(person,'unhand'),'small');
    item.append(face,who,action);
    return item;
  }));
}

const matches = person => {
  const query = $('#desk-search').value.trim();
  return !query || person.student_no.includes(query) || person.name.includes(query);
};

function badge(text,warn) { return element('span',text,'desk-badge' + (warn ? ' warn' : '')); }

// 관리자 계정 작업은 기존 관리자 API를 그대로 씁니다.
async function adminAction(action,args,question,done) {
  if (busy || (question && !window.confirm(question))) return;
  busy = true;
  try {
    await request(action,args,admin);
    report(done);
  } catch (error) {
    if (error.expired) remember(null);
    report(error.message);
  } finally { busy = false; }
  await load();
}

function renderUsers() {
  const box = $('#desk-extra');
  if (!extra) { box.replaceChildren(element('p','불러오는 중…','muted')); return; }
  const people = extra.filter(matches);
  box.replaceChildren(element('p',`여권 ${extra.length}명 중 ${people.length}명 표시 · 계정을 지우면 기록과 받을 과자도 함께 지워져요.`,'muted'));
  for (const person of people.slice(0,200)) {
    const row = element('article',null,'panel desk-user');
    const who = element('div',null,'desk-who');
    const name = element('strong',`${person.student_no} ${person.name}`);
    if (person.online) name.append(badge('접속 중'));
    if (person.revisit) name.append(badge('재방문'));
    if (person.disabled) name.append(badge('비활성',true));
    if (person.locked) name.append(badge('PIN 잠김',true));
    who.append(name,element('small',`체험 ${person.games}/${STAMPS.length} · ${rewardText(person.rewards) || '받을 과자 없음'}`,'muted'));
    const actions = element('div',null,'row');
    const act = (label,kind,question,done) => button(label,() => adminAction('account_action',{id:person.id,kind},question,done),'small');
    actions.append(
      act('강제 로그아웃','kick',`${person.name}님을 모든 PC에서 로그아웃할까요?`,'로그아웃시켰어요.'),
      act('PIN 잠금 해제','unlock',null,'잠금을 풀었어요.'),
      act(person.disabled ? '활성화' : '비활성화',person.disabled ? 'enable' : 'disable',
        person.disabled ? null : `${person.name}님을 비활성화할까요? 랭킹에서도 빠져요.`,person.disabled ? '활성화했어요.' : '비활성화했어요.'),
      act('계정 삭제','delete',`${person.student_no} ${person.name}님의 여권과 모든 기록을 지울까요? 되돌릴 수 없어요.`,'계정을 지웠어요.')
    );
    row.append(element('span',person.avatar || '🙂','desk-face'),who,actions);
    box.append(row);
  }
  if (people.length > 200) box.append(element('p','검색어로 더 좁혀 주세요. (200명까지 표시)','muted'));
}

function renderRecords() {
  const box = $('#desk-extra');
  if (!extra) { box.replaceChildren(element('p','불러오는 중…','muted')); return; }
  box.replaceChildren();
  box.classList.add('desk-records');
  const titles = {typing:'타자 연습',flight:'플래피 비행',lotto:'로또 1등까지'};
  const format = record => record.game === 'typing' ? `${record.score}타/분 · 정확도 ${record.accuracy}%`
    : record.game === 'flight' ? `${record.score}개 통과` : `${record.score.toLocaleString('ko-KR')}회`;
  for (const [game,title] of Object.entries(titles)) {
    const records = extra.filter(record => record.game === game && matches(record));
    box.append(element('h3',`${title} · ${records.length}명`));
    for (const record of records.slice(0,30)) {
      const row = element('article',null,'panel desk-user');
      const who = element('div',null,'desk-who');
      const name = element('strong',`${record.place}위 · ${record.student_no} ${record.name}`);
      if (record.disabled) name.append(badge('비활성',true));
      who.append(name,element('small',format(record),'muted'));
      const actions = element('div',null,'row');
      actions.append(
        button('기록 삭제',() => adminAction('record_delete',{id:record.id},`${record.name}님의 ${title} 기록을 지울까요?`,'기록을 지웠어요.'),'small'),
        button('계정 삭제',() => adminAction('account_action',{id:record.account_id,kind:'delete'},`${record.student_no} ${record.name}님의 여권과 모든 기록을 지울까요? 되돌릴 수 없어요.`,'계정을 지웠어요.'),'small')
      );
      row.append(element('span',record.avatar || '🙂','desk-face'),who,actions);
      box.append(row);
    }
  }
}

async function hand(person,action) {
  if (busy) return;
  if (action === 'unhand' && !window.confirm(`${person.name}님을 다시 '안 받음'으로 바꿀까요?`)) return;
  busy = true;
  try {
    await desk(action,{id:person.id});
    report(action === 'hand' ? `${person.name}님: ${rewardText(person.rewards)} 지급 완료` : `${person.name}님을 되돌렸어요.`);
    await load();
  } catch (error) { report(error.message); }
  finally { busy = false; }
}

$('#desk-login').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = form.querySelector('[role=status]');
  status.textContent = '확인 중…';
  try {
    const next = await request('admin_login',Object.fromEntries(new FormData(form)));
    form.reset();
    status.textContent = '';
    remember(next);
    await load();
  } catch (error) { status.textContent = error.message; }
};
$('#desk-logout').onclick = async () => {
  const actor = admin;
  clearTimeout(timer);
  remember(null);
  await request('logout',{},actor).catch(() => {});
};
$('#desk-search').oninput = () => data && render();
$('#desk-pending').onclick = () => {
  onlyPending = !onlyPending;
  $('#desk-pending').setAttribute('aria-pressed',String(onlyPending));
  if (data) render();
};
$('#desk-refresh').onclick = load;
for (const control of document.querySelectorAll('[data-tab]')) {
  control.onclick = () => { tab = control.dataset.tab; extra = null; if (data) render(); void load(); };
}

if (!client) {
  $('#desk-notice').hidden = false;
  $('#desk-notice').textContent = connectionHint;
} else {
  try { remember(JSON.parse(sessionStorage.getItem(STORE) || 'null')); } catch { remember(null); }
  void load();
}
