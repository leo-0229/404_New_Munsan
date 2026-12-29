import {client,connectionHint,request} from './db.js';
import {button,element,recordNames,scoreText} from './ui.js';
import {forgetAdmin,readAdmin,saveAdmin,watchAdmin} from './admin-session.js';
import {skimPanel} from './skim.js';
import {pendingRewards,rewardText,STAMPS} from './passport.js';

const $ = selector => document.querySelector(selector);
const REFRESH_MS = 8000;
let admin = null;
let data = null;
let timer = 0;
let busy = false;
let toastTimer = 0;
let onlyPending = true;
let tab = 'treats';
let extra = null;
let last = null;

function report(message) {
  clearTimeout(toastTimer);
  $('#toast').textContent = message;
  toastTimer = setTimeout(() => { $('#toast').textContent = ''; },4000);
}

function show(next) {
  admin = next;
  $('#desk-login').hidden = Boolean(admin);
  $('#desk-board').hidden = !admin;
  $('#desk-logout').hidden = !admin;
}

// 로그인이 끝났을 때. 다른 탭에서 새로 로그인했다면 그 로그인을 이어 씁니다.
function expired() {
  forgetAdmin(admin);
  show(readAdmin());
  if (!admin) report('세션이 끝났어요. 다시 로그인해 주세요.');
}

async function desk(action,args) {
  try {
    return await request('desk',{action,args},admin);
  } catch (error) {
    if (error.expired) expired();
    throw error;
  }
}

async function load() {
  if (!admin) return;
  clearTimeout(timer);
  try {
    data = await desk('summary');
    if (!['treats','stock','skim'].includes(tab) && !busy) extra = await desk(tab);
    render();
    $('#desk-updated').textContent = new Date().toLocaleTimeString('ko-KR',{timeZone:'Asia/Seoul'}) + ' 갱신';
  } catch (error) {
    if (admin) $('#desk-updated').textContent = error.message;
  } finally {
    if (admin) timer = setTimeout(load,REFRESH_MS);
  }
}

const reasons = {start:'체험 3개',complete:'체험 이수',complete_choco:'체험 이수',typing_goal:'타자 목표 달성',typing_best:'타자 부스 최고',flight_best:'비행 부스 최고',ten_perfect:'10초 정확히'};
// 8초마다 목록을 다시 그려도 고른 간식이 남도록 학생별로 보관합니다.
const picks = new Map();

function owedOf(person) {
  const owed = {};
  for (const reward of pendingRewards(person.rewards)) owed[reward.item] = (owed[reward.item] ?? 0) + reward.quantity;
  for (const grp of Object.keys(owed)) {
    owed[grp] = Math.min(owed[grp],data.snacks.filter(snack => snack.grp === grp).reduce((sum,snack) => sum + Math.max(0,snack.left),0));
  }
  return owed;
}

// 많이 남은 것부터 미리 골라 둡니다. 마이쮸가 맛별로 나뉘어 있으면(예전 SQL) 저절로 고르지 않습니다.
function chosenOf(person) {
  const saved = picks.get(person.id) ?? {};
  const chosen = {};
  for (const [grp,count] of Object.entries(owedOf(person))) {
    const room = new Map(data.snacks.filter(snack => snack.grp === grp).map(snack => [snack.item,Math.max(0,snack.left)]));
    const list = [];
    const add = item => { list.push(item); room.set(item,room.get(item)-1); };
    for (const item of count ? (saved[grp] ?? []).slice(-count) : []) if (room.get(item) > 0) add(item);
    while ((grp !== 'maichew' || room.size === 1) && list.length < count) add([...room].reduce((most,next) => next[1] > most[1] ? next : most)[0]);
    chosen[grp] = list;
  }
  picks.set(person.id,chosen);
  return chosen;
}

// 줄 선 학생에게 줄 간식. 다른 것을 누르면 먼저 고른 것부터 바뀝니다.
function picker(person) {
  const box = element('div',null,'desk-picks');
  const chosen = chosenOf(person);
  const owed = owedOf(person);
  for (const [grp,list] of Object.entries(chosen)) {
    const count = owed[grp];
    const row = element('div',null,'row');
    const choices = data.snacks.filter(snack => snack.grp === grp);
    if (choices.length === 1) {
      row.append(element('span',`${choices[0].label} ${count}개 · ${choices[0].left}개 남음`,'desk-single'));
      box.append(row);
      continue;
    }
    row.append(element('small',`${data.groups.find(group => group.grp === grp).label} ${list.length}/${count}`,list.length === count ? 'done' : ''));
    for (const snack of choices) {
      const mine = list.filter(item => item === snack.item).length;
      const chip = button(snack.label.replace('마이쮸 ','') + (mine > 1 ? ` ×${mine}` : ''),() => {
        if (!count) return;
        picks.set(person.id,{...chosen,[grp]:[...list,snack.item].slice(-count)});
        render();
        if ($('#desk-search').value) $('#desk-search').focus();
      });
      chip.append(element('i',String(snack.left)));
      chip.setAttribute('aria-pressed',String(mine > 0));
      chip.disabled = snack.left <= mine;
      row.append(chip);
    }
    box.append(row);
  }
  return box;
}

function stat(label,value,note) {
  const box = element('div',null,'desk-stat');
  box.append(element('span',label),element('strong',value.toLocaleString('ko-KR')));
  if (note) box.append(element('small',note));
  return box;
}

function render() {
  if (!data.snacks) {
    $('#desk-notice').hidden = false;
    $('#desk-notice').textContent = 'Supabase SQL Editor에서 간식 SQL(snacks.sql)을 실행하면 도장 데스크를 쓸 수 있어요.';
    return;
  }
  $('#desk-notice').hidden = true;
  const waiting = data.people.filter(person => person.pending).length;
  $('#desk-stats').replaceChildren(
    stat('현재 접속',data.online,'최근 75초 안에 움직인 학생'),
    stat('간식 대기 줄',waiting,'간식을 아직 안 받은 사람'),
    stat('이수 완료',data.completed,`체험 중 ${data.playing.toLocaleString('ko-KR')}명`),
    stat('가입한 여권',data.accounts)
  );
  $('#desk-groups').replaceChildren(...data.groups.map(group =>
    element('span',`${group.label} · 줄 선 학생 몫 ${group.owed}개 빼고 ${Math.max(0,group.free)}개 여유`,'desk-badge' + (group.free <= 0 ? ' warn' : ''))));
  $('#desk-stock').replaceChildren(...data.snacks.map(item => {
    const box = element('div',null,'desk-item' + (item.left <= 0 ? ' empty' : item.left <= item.stock * .1 ? ' low' : ''));
    const head = element('div',null,'row');
    head.append(element('strong',item.label),element('span',item.left > 0 ? `${item.left}개 남음` : '재고 소진','desk-left'));
    const bar = element('i',null,'desk-bar');
    const fill = element('b');
    fill.style.width = `${Math.min(100,(item.stock-item.left) / Math.max(1,item.stock) * 100)}%`;
    bar.append(fill);
    const gone = item.stock - item.left;
    const edit = (label,question,now,action,key) => button(label,async () => {
      const value = window.prompt(`${item.label}: ${question}`,String(now));
      if (value == null) return;
      const number = Number(value);
      if (!value.trim() || !Number.isInteger(number) || number < 0 || number > 100000) { report('0~100000 사이의 정수로 입력해 주세요.'); return; }
      if (number === now) return;
      try {
        await desk(action,{item:item.item,[key]:number});
        await load();
        report(`${item.label} 수량을 고쳤어요.`);
      } catch (error) { report(error.message.includes('지원하지 않는') ? 'Supabase에서 snacks.sql을 다시 실행해 주세요.' : error.message); }
    },'small');
    const edits = element('div',null,'desk-edits');
    edits.append(
      edit('전체 수 고치기','처음부터 있던 것과 더 사 온 것을 합친 전체 개수 (남은 수도 같이 바뀌어요)',item.stock,'total','value'),
      edit('나간 수 고치기','지금까지 나간 개수, 빼돌리기 포함 (남은 수도 같이 바뀌어요)',gone,'gone','value'),
      edit('남은 수 맞추기','지금 실제로 남은 개수 (전체 수도 같이 바뀌어요)',item.left,'count','left'));
    box.append(head,bar,element('p',`나간 것 ${gone}개 · 전체 ${item.stock}개` + (item.grp === 'special' ? ' · 10.000초, 최종 1등용' : '')),edits);
    return box;
  }));
  for (const control of document.querySelectorAll('[data-tab]')) control.setAttribute('aria-pressed',String(control.dataset.tab === tab));
  $('#desk-stock').hidden = tab !== 'stock';
  $('#desk-tools').hidden = tab === 'stock' || tab === 'skim';
  $('#desk-last').hidden = tab !== 'treats' || !last;
  if (last) $('#desk-last').replaceChildren(element('span',last.text),button('되돌리기',() => hand(last.person,'unhand'),'small'));
  $('#desk-pending').hidden = tab !== 'treats';
  $('#desk-list').hidden = tab !== 'treats';
  $('#desk-extra').hidden = tab === 'treats' || tab === 'stock';
  if (tab === 'stock') return;
  if (tab === 'skim') { renderSkim(); return; }
  if (tab === 'users') { renderUsers(); return; }
  if (tab === 'records') { renderRecords(); return; }
  if (tab === 'handouts') { renderHandouts(); return; }
  const query = $('#desk-search').value.trim();
  // 이름을 찾을 때는 이미 받은 사람도 보여 줍니다.
  const people = data.people.filter(person => query ? matches(person) : !onlyPending || person.pending);
  const list = $('#desk-list');
  if (!people.length) {
    list.replaceChildren(element('li',query ? '찾는 사람이 없어요.' : onlyPending ? '지금은 기다리는 사람이 없어요.' : '아직 간식을 받을 사람이 없어요.','desk-empty'));
    return;
  }
  list.replaceChildren(...people.map(person => {
    const item = element('li',null,person.pending ? 'pending' : 'handed');
    const face = element('span',person.avatar || '🙂','desk-face');
    face.setAttribute('aria-hidden','true');
    const who = element('div',null,'desk-who');
    who.append(element('strong',`${person.student_no} ${person.name}`),
      element('span',person.pending ? rewardText(pendingRewards(person.rewards)) : '모두 받음','desk-treats'),
      element('small',`체험 ${person.games}/${STAMPS.length} · ${(person.pending ? pendingRewards(person.rewards) : person.rewards)
        .map(reward => reasons[reward.kind]).filter((reason,index,all) => all.indexOf(reason) === index).join(' · ')}`,'muted'));
    if (person.given.length) who.append(element('small',`건넨 간식: ${rewardText(person.given)}`,'muted'));
    if (person.pending) who.append(picker(person));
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
    if (error.expired) expired();
    else report(error.message);
  } finally { busy = false; }
  await load();
}

function renderUsers() {
  const box = $('#desk-extra');
  if (!extra) { box.replaceChildren(element('p','불러오는 중…','muted')); return; }
  const people = extra.filter(matches);
  box.replaceChildren(element('p',`여권 ${extra.length}명 중 ${people.length}명 표시 · 계정을 지우면 기록과 받을 간식도 함께 지워져요. 이미 건넨 간식 기록은 재고 계산을 위해 남아요.`,'muted'));
  for (const person of people.slice(0,200)) {
    const row = element('article',null,'panel desk-user');
    const who = element('div',null,'desk-who');
    const name = element('strong',`${person.student_no} ${person.name}`);
    if (person.online) name.append(badge('접속 중'));
    if (person.revisit) name.append(badge('재방문'));
    if (person.disabled) name.append(badge('비활성',true));
    if (person.locked) name.append(badge('PIN 잠김',true));
    who.append(name,element('small',`체험 ${person.games}/${STAMPS.length} · ${rewardText(pendingRewards(person.rewards)) || '받을 간식 없음'}`,'muted'));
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
    for (const [game,title] of Object.entries(recordNames)) {
    const records = extra.filter(record => record.game === game && matches(record));
    box.append(element('h3',`${title} · ${records.length}명`));
    for (const record of records.slice(0,30)) {
      const row = element('article',null,'panel desk-user');
      const who = element('div',null,'desk-who');
      const name = element('strong',`${record.place}위 · ${record.student_no} ${record.name}`);
      if (record.disabled) name.append(badge('비활성',true));
      who.append(name,element('small',scoreText(record),'muted'));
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
  const items = {};
  if (action === 'hand') {
    const chosen = chosenOf(person);
    for (const [grp,count] of Object.entries(owedOf(person))) {
      if (chosen[grp].length === count) continue;
      report(`${data.groups.find(group => group.grp === grp).label} ${count}개를 골라 주세요.`);
      return;
    }
    for (const item of Object.values(chosen).flat()) items[item] = (items[item] ?? 0) + 1;
  } else if (!window.confirm(`${person.name}님에게 마지막으로 건넨 간식을 '안 받음'으로 되돌릴까요? 재고도 돌아와요.`)) return;
  busy = true;
  try {
    await desk(action,action === 'hand' ? {id:person.id,picks:items} : {id:person.id});
    picks.delete(person.id);
    if (action === 'hand') {
      const given = Object.entries(items).map(([item,count]) => `${data.snacks.find(snack => snack.item === item).label} ${count}개`).join(', ');
      last = {person,text:`방금 ${person.student_no} ${person.name} · ${given || '재고 없음'}`};
      $('#desk-search').value = '';
      $('#desk-search').focus();
    } else {
      last = null;
      report(`${person.name}님을 되돌렸어요.`);
    }
  } catch (error) { report(error.message); }
  finally { busy = false; }
  await load();
}

// 이수와 상관없이 직접 건넨 간식(선생님, 방과 후 특별 간식). 입력하던 내용이 지워지지 않게 폼은 한 번만 만듭니다.
const sources = {teacher:'선생님',special:'특별 간식',etc:'기타',skim:'빼돌리기',reward:'이수 간식'};
let giveForm = null;
const giveLog = element('div',null,'stack');

function buildGiveForm() {
  const form = element('form',null,'panel desk-give');
  form.autocomplete = 'off';
  const field = (label,control,name) => {
    const wrap = element('label',label);
    control.name = name;
    wrap.append(control);
    form.append(wrap);
    return control;
  };
  const options = (select,entries) => { for (const [value,label] of entries) select.append(new Option(label,value)); return select; };
  const snack = field('간식',options(document.createElement('select'),data.snacks.map(item => [item.item,item.label])),'item');
  if (data.snacks.some(item => item.item === 'ferrero')) snack.value = 'ferrero';
  field('개수',Object.assign(document.createElement('input'),{type:'number',min:1,max:100,value:1,required:true}),'quantity');
  field('구분',options(document.createElement('select'),Object.entries(sources).filter(([key]) => !['reward','skim'].includes(key))),'source');
  const recipient = field('누구에게',Object.assign(document.createElement('input'),{required:true,maxLength:40,placeholder:'예: 김○○ 선생님'}),'recipient');
  const note = field('메모(선택)',Object.assign(document.createElement('input'),{maxLength:100}),'note');
  form.append(element('button','주고 기록하기','blue'));
  form.onsubmit = async event => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    const values = Object.fromEntries(new FormData(form));
    try {
      await desk('give',{...values,quantity:Number(values.quantity)});
      report(`${values.recipient}: ${snack.selectedOptions[0].text} ${values.quantity}개 기록했어요.`);
      recipient.value = note.value = '';
      form.elements.quantity.value = '1';
    } catch (error) { report(error.message); }
    finally { busy = false; }
    await load();
  };
  return form;
}

let skim = null;
function renderSkim() {
  const box = $('#desk-extra');
  skim ??= skimPanel({desk,report,changed:() => { void load(); }});
  if (skim.node.parentNode !== box) box.replaceChildren(skim.node);
  skim.draw(data.snacks);
}

function renderHandouts() {
  const box = $('#desk-extra');
  giveForm ??= buildGiveForm();
  if (giveForm.parentNode !== box) box.replaceChildren(giveForm,giveLog);
  if (!extra) { giveLog.replaceChildren(element('p','불러오는 중…','muted')); return; }
  const query = $('#desk-search').value.trim();
  const logs = extra.filter(log => !query || log.recipient.includes(query) || log.note.includes(query) || log.label.includes(query));
  giveLog.replaceChildren(element('p',`나간 간식 기록 ${extra.length}건 중 ${logs.length}건 · 이수 간식은 간식 지급 탭에서 되돌려요.`,'muted'));
  for (const log of logs.slice(0,200)) {
    const row = element('article',null,'panel desk-log');
    const who = element('div',null,'desk-who');
    const name = element('strong',log.recipient);
    name.append(badge(sources[log.source]));
    const time = new Date(log.created_at).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
    who.append(name,element('small',`${log.label} ${log.quantity}개 · ${time}` + (log.note ? ` · ${log.note}` : ''),'muted'));
    row.append(who);
    if (log.source !== 'reward') row.append(button('기록 취소',async () => {
      if (busy || !window.confirm(`${log.recipient} · ${log.label} ${log.quantity}개 기록을 지우고 재고를 되돌릴까요?`)) return;
      busy = true;
      try { await desk('cancel',{id:log.id}); report('기록을 취소했어요.'); }
      catch (error) { report(error.message); }
      finally { busy = false; }
      await load();
    },'small'));
    giveLog.append(row);
  }
  if (logs.length > 200) giveLog.append(element('p','검색어로 더 좁혀 주세요. (200건까지 표시)','muted'));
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
    saveAdmin(next);
    show(next);
    await load();
  } catch (error) { status.textContent = error.message; }
};
$('#desk-logout').onclick = async () => {
  const actor = admin;
  clearTimeout(timer);
  forgetAdmin(actor);
  show(null);
  await request('logout',{},actor).catch(() => {});
};
$('#desk-search').oninput = () => data && render();
// 학번을 치고 Enter를 누르면 바로 건넨 것으로 기록합니다. 받을 사람이 딱 한 명일 때만 됩니다.
$('#desk-search').onkeydown = event => {
  if (event.key !== 'Enter' || event.isComposing || event.repeat || tab !== 'treats' || !data?.snacks) return;
  const query = $('#desk-search').value.trim();
  if (!query) return;
  const found = data.people.filter(person => person.pending && matches(person));
  const exact = found.filter(person => person.student_no === query || person.name === query);
  const [person,...others] = exact.length ? exact : found;
  if (person && !others.length) void hand(person,'hand');
  else report(person ? '여러 명이에요. 학번을 끝까지 쳐 주세요.' : '받을 간식이 있는 사람이 없어요.');
};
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
  show(readAdmin());
  watchAdmin(next => {
    if (next?.token === admin?.token) return;
    show(next);
    void load();
  });
  void load();
}
