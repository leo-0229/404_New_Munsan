import {client,connectionHint,request,watchRoom} from './db.js';
import {games,launchGame} from './games.js';
import {banner,clearEffects,confetti,stamp} from './fx.js';
import {renderAdmin} from './admin.js';
import {saveAdmin} from './admin-session.js';
import {button,element,recordNames,scoreText} from './ui.js';
import {boothGuide} from './guide.js';
import {pokerRoom} from './poker.js';
import {passportCard,erasePanel,passportDesk,pendingRewards,rewardText,isMandatory,progressOf,progressText,stampName,REQUIRED} from './passport.js';

const $ = selector => document.querySelector(selector);
const modal = $('#modal');
const body = $('#modal-body');
const toast = $('#toast');
let controller;
let user;
let toastTimer;
let lastActivity = Date.now();
let signingOut = false;
let idleWarned = false;
const IDLE_LIMIT = 7*60*1000;
const IDLE_WARN = 6*60*1000;
let guestBusy = false;
let playPresses = 0;
let lastPress = -Infinity;
const completedGames = new Set();
let welcome = false; // 방금 로그인했는데 아직 체험이 없으면 이용 안내를 먼저 보여 줍니다.
let profile = {};
const pendingGames = new Set();
const gameGoal = $('#game-goal');
const gameCompletion = $('#game-completion');

function report(message,stay = 4500) {
  clearTimeout(toastTimer);
  (modal.open ? modal : document.body).append(toast);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; },stay);
}

// 처음 성공한 뒤에는 닫기(×)와 게임 단추를 치우고 「도장 찍기」만 남깁니다.
const closeButton = $('#close');
function lockGame(locked) {
  body.inert = locked;
  closeButton.hidden = locked;
  for (const control of body.querySelectorAll('button')) {
    control.classList.toggle('after-game',locked && /[가-힣]/.test(control.textContent));
  }
}

function closeModal() {
  lockGame(false);
  controller?.abort();
  controller = undefined;
  if (modal.open) modal.close();
  document.body.append(toast);
  body.replaceChildren();
}

function openModal(title) {
  controller?.abort();
  controller = new AbortController();
  lockGame(false);
  body.replaceChildren();
  clearEffects(modal);
  modal.classList.remove('game-modal');
  gameGoal.hidden = true;
  gameCompletion.hidden = true;
  gameCompletion.replaceChildren();
  toast.textContent = '';
  $('#modal-title').textContent = title;
  if (!modal.open) modal.showModal();
  return controller.signal;
}
$('#close').onclick = closeModal;
modal.addEventListener('cancel', event => {
  event.preventDefault();
  if (closeButton.hidden) gameCompletion.querySelector('button')?.click();
  else closeModal();
});
// Esc를 거듭 누르면 브라우저가 창을 직접 닫을 수 있어, 그때도 게임을 정리합니다.
modal.addEventListener('close',() => { if (!modal.open && controller) closeModal(); });
// 끝난 게임이 키보드에 반응하지 않게 막습니다.
window.addEventListener('keydown',event => {
  if (!body.inert || !modal.open || gameCompletion.contains(event.target) || ['Tab','Escape'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
},true);

// 실수로 새로 고침해도 PIN을 다시 치지 않게 이 탭에만 토큰을 둡니다. 7분 넘게 비웠던 자리는 이어 주지 않습니다.
const VISIT = 'booth-visit';
function keepVisit() {
  if (user && !user.admin) sessionStorage.setItem(VISIT,JSON.stringify({user,at:lastActivity}));
  else sessionStorage.removeItem(VISIT);
}
function resumeVisit() {
  let visit;
  try { visit = JSON.parse(sessionStorage.getItem(VISIT) || 'null'); } catch { visit = null; }
  if (!client || !visit?.user?.token) return;
  if (Date.now() - visit.at >= IDLE_LIMIT) {
    sessionStorage.removeItem(VISIT);
    void request('logout',{},visit.user).catch(() => {});
    return;
  }
  showUser(visit.user);
  lastActivity = visit.at;
  keepVisit();
}
window.addEventListener('pagehide',keepVisit);

function showUser(next) {
  user = next;
  completedGames.clear();
  profile = {};
  pendingGames.clear();
  lastActivity = Date.now();
  const identity = $('#identity');
  identity.hidden = !user;
  identity.textContent = user ? (user.admin ? 'Admin' : `${user.student_no} ${user.name} · 내 여권`) : '';
  $('#login').textContent = user ? '로그아웃 / 다음 사람 시작하기' : '로그인';
  $('#admin-panel').hidden = !user?.admin;
  $('#admin-login').hidden = Boolean(user);
  $('#hero-login').hidden = Boolean(user);
  for (const region of document.querySelectorAll('[data-member]')) region.hidden = !user;
  $('#guestbook').hidden = !user || user.admin;
  $('#poker').hidden = true;
  playPresses = 0;
  $('nav a[href="#guestbook"]').hidden = !user || user.admin;
  $('#guest-name').textContent = user && !user.admin ? user.name : '';
  updateProgress();
  keepVisit();
  if (user && !user.admin) void loadMe();
}

async function loadMe() {
  const actor = user;
  try {
    const me = await api('me',{},actor);
    if (actor !== user) return;
    profile = me;
    for (const game of me.games) completedGames.add(game);
    updateProgress();
    if (welcome && !me.games.length && !modal.open) openGuide();
    welcome = false;
  } catch (error) {
    if (actor === user && !error.expired) report(error.message);
  }
}

function updateProgress() {
  const progress = progressOf(completedGames);
  const count = progress.count;
  const treats = rewardText(pendingRewards(profile.rewards));
  $('#experience-progress').textContent = `${progressText(progress)}` + (treats ? ` · 받을 간식 ${treats}` : '');
  $('#experience-count').textContent = `${progress.steps}/${REQUIRED}`;
  $('#guest-progress').textContent = progress.complete
    ? '이수 완료!'
    : progressText(progress);
  if (user && !user.admin) $('#login').textContent = progress.complete ? '이름 남기고 로그아웃' : '로그아웃 / 다음 사람 시작하기';
  $('#guest-sign').disabled = guestBusy || !user || user.admin || !progress.complete;
  for (const card of document.querySelectorAll('.game-card')) {
    const done = completedGames.has(card.dataset.game);
    card.querySelector('.game-done').hidden = !done;
    card.classList.toggle('completed',done);
  }
}

function resetPerson() {
  welcome = false;
  closeModal();
  showUser(undefined);
  $('#online').textContent = '접속 현황';
}

async function api(action,args,actor=user) {
  try { return await request(action,args,actor); }
  catch (error) {
    if (error.expired && actor && actor === user) {
      resetPerson();
      report('세션이 종료되었습니다. 다시 로그인해 주세요.');
    }
    throw error;
  }
}

// byButton: 본인이 로그아웃 단추를 누른 경우. 이수했다면 방명록에 이름도 남깁니다. 자리를 비워 저절로 로그아웃될 때는 남기지 않습니다.
async function signOut(byButton = false) {
  if (!user || signingOut) return;
  signingOut = true;
  const actor = user;
  const leaveName = byButton && !actor.admin && !guestBusy && progressOf(completedGames).complete;
  resetPerson();
  try {
    // 방명록을 남기면 서버가 로그아웃까지 합니다. 남기지 못했으면 로그아웃만 합니다.
    const signed = leaveName && await request('guest_sign',{},actor).then(() => true,() => false);
    if (!signed) await request('logout',{},actor);
    if (!user) report(signed ? '방명록에 이름을 남겼습니다. 다음 사람이 시작할 수 있어요.'
      : leaveName ? '로그아웃했지만 방명록에 이름을 남기지 못했어요. 다시 로그인해 남겨 주세요.' : '로그아웃했습니다. 다음 사람이 시작할 수 있어요.');
  } catch (error) {
    if (!user && !error.expired) report('이 PC를 초기화했습니다. 접속 현황은 잠시 후 갱신됩니다.');
  } finally { signingOut = false; }
  void refreshOnline();
}

for (const event of ['pointerdown','keydown','input']) {
  window.addEventListener(event, () => {
    lastActivity = Date.now();
    if (idleWarned) { idleWarned = false; toast.textContent = ''; }
  },{passive:true});
}

function openLogin(admin=false,onSuccess) {
  if (!client) { report('Supabase 연결 후 로그인할 수 있어요.'); return; }
  const signal = openModal(admin ? '관리자 로그인' : '404 ROOM 출입국 관리소');
  if (!admin) {
    modal.classList.add('game-modal');
    passportDesk({body,request,signal,onDone:next => {
      if (signal.aborted) return;
      showUser(next);
      closeModal();
      welcome = !next.admin && !onSuccess;
      report(`${next.name}님, 환영합니다!`);
      void refreshOnline();
      onSuccess?.();
    }});
    return;
  }
  const form = document.createElement('form');
  form.autocomplete = 'off';
  form.innerHTML = admin
    ? '<label>관리자 계정<input value="Admin" readonly></label><label>관리자 비밀번호<input name="password" type="password" autocomplete="off" required minlength="8" maxlength="64"></label><div class="row"><button class="blue">로그인</button></div>'
    : '<label>학번<input name="student_no" inputmode="numeric" pattern="[0-9]{3,12}" maxlength="12" required></label><label>이름<input name="name" maxlength="30" required></label><label>4자리 PIN<input name="password" type="password" autocomplete="off" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label><div class="row"><button class="blue" name="mode" value="login">로그인</button><button name="mode" value="register">처음이면 가입</button></div>';
  const status = element('p','','error');
  status.setAttribute('role','status');
  form.append(status);
  body.append(form);
  form.onsubmit = async event => {
    event.preventDefault();
    const args = Object.fromEntries(new FormData(form));
    const controls = form.querySelectorAll('button');
    const action = admin ? 'admin_login' : event.submitter?.value || 'login';
    for (const control of controls) control.disabled = true;
    status.textContent = '확인 중…';
    try {
      const next = await request(action,args);
      if (signal.aborted) {
        void request('logout',{},next).catch(() => {});
        return;
      }
      form.reset();
      showUser(next);
      closeModal();
      report(`${next.name}님, 환영합니다!`);
      void refreshOnline();
      onSuccess?.();
    } catch (error) {
      if (!signal.aborted) status.textContent = error.message;
    } finally {
      for (const control of controls) control.disabled = false;
    }
  };
  form.querySelector('input:not([readonly])').focus();
}

// 첫 가이드 화면. 처음 온 학생에게는 저절로 뜨고, 첫 화면의 「이용 안내」로 다시 볼 수 있습니다.
function openGuide() {
  openModal('부스 이용 안내');
  boothGuide({body,member:Boolean(user),onStart:() => {
    closeModal();
    if (user) $('#games').scrollIntoView({behavior:'smooth'});
    else openLogin();
  }});
}
$('#guide').onclick = openGuide;
// 숨은 게임: 로그인한 뒤 첫 화면 그림의 ▶를 잇달아 다섯 번 누르면 포커 탭이 생깁니다. 다음 사람에게는 다시 숨깁니다.
$('#play-tile').onclick = event => {
  if (!user) return;
  playPresses = event.timeStamp - lastPress < 2000 ? playPresses + 1 : 1;
  lastPress = event.timeStamp;
  event.currentTarget.animate([{scale:1},{scale:.88},{scale:1}],160);
  if (playPresses < 5) return;
  playPresses = 0;
  $('#poker').hidden = false;
  openPoker();
};
function openPoker() {
  if (!user) return;
  const signal = openModal('텍사스 홀덤');
  modal.classList.add('game-modal');
  pokerRoom({body,signal,api,actor:user,report});
}
$('#poker').onclick = openPoker;
$('#login').onclick = () => user ? void signOut(true) : openLogin();
$('#hero-login').onclick = () => openLogin();
$('#admin-login').onclick = () => openLogin(true,openAdmin);
$('#admin-panel').onclick = openAdmin;
$('#identity').onclick = () => {
  if (!user || user.admin) return;
  const signal = openModal('내 여권');
  const actor = user;
  const card = element('div');
  const draw = () => card.replaceChildren(passportCard({...profile,student_no:actor.student_no,name:actor.name,games:[...completedGames]}));
  body.append(card,erasePanel(async pin => {
    await api('erase',{pin},actor);
    if (actor !== user) return;
    resetPerson();
    report('내 데이터를 모두 지웠어요.');
    void refreshOnline();
  }));
  draw();
  void loadMe().then(() => { if (!signal.aborted && actor === user) draw(); });
};
function openAdmin() {
  if (!user?.admin) return;
  const signal = openModal('관리자 도구');
  // 로그인을 도장 데스크로 넘깁니다. 데스크에서 비밀번호를 또 묻지 않고, 이 화면은 관리자에서 빠져나옵니다.
  const openDesk = () => {
    saveAdmin(user);
    setTimeout(() => { resetPerson(); report('로그인을 도장 데스크로 넘겼어요.'); });
  };
  void renderAdmin({body,signal,api,report,openDesk});
}

let onlinePanel;
async function refreshOnline() {
  if (!client) return;
  const actor = user;
  const panel = onlinePanel;
  try {
    const data = await api('online',{},actor);
    if (actor !== user) return;
    $('#online').textContent = `접속 ${data.count}명`;
    if (!panel?.isConnected) return;
    panel.replaceChildren(element('p',`현재 접속 중인 학생 ${data.count}명`));
    if (actor?.admin && data.people?.length) {
      const list = element('ul');
      for (const person of data.people) list.append(element('li',`${person.student_no} ${person.name}`));
      panel.append(list);
    }
  } catch (error) {
    if (panel?.isConnected) panel.replaceChildren(element('p',error.message,'error'));
  }
}
$('#online').onclick = () => {
  openModal('현재 접속자');
  onlinePanel = element('div',client ? '불러오는 중…' : 'Supabase를 연결하면 접속 현황을 볼 수 있어요.');
  body.append(onlinePanel);
  void refreshOnline();
};
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && user && Date.now() - lastActivity >= IDLE_LIMIT) void signOut();
});
setInterval(() => {
  const idle = Date.now() - lastActivity;
  keepVisit();
  if (user && idle >= IDLE_LIMIT) { idleWarned = false; void signOut(); return; }
  if (user && idle >= IDLE_WARN) {
    idleWarned = true;
    report('조작이 없어 곧 자동으로 로그아웃돼요. 계속하려면 화면을 누르거나 아무 키나 치세요.',21000);
  }
  void refreshOnline();
},20000);

const treatReasons = {typing_goal:'목표 타수 달성!',typing_best:'부스 1등!',flight_best:'부스 1등!',ten_perfect:'정확히 10.000초!'};
// 게임이 끝날 때마다 저절로 부릅니다. 서버는 내 최고 기록일 때만 바꿔 저장합니다. 실패하면 한 번 더 시도합니다.
async function save(game,score,accuracy,retry = true) {
  if (!user) return false;
  const actor = user;
  try {
    const result = await api('record',{game,score,accuracy},actor);
    if (user !== actor) return true;
    const treats = rewardText(result?.fresh ?? []);
    const text = scoreText({game,score,accuracy});
    if (treats) {
      report(`${result.fresh.map(reward => treatReasons[reward.kind]).filter(Boolean).join(' ')} ${treats} → 도장 데스크`,8000);
      void loadMe();
    } else if (result?.best) report(`부스 1등! ${text}`);
    else if (result?.improved) report(`내 최고 기록 ${text}` + (result.place ? ` · ${result.place}위` : ''));
    return result ?? true;
  } catch (error) {
    if (user !== actor || error.expired) return false;
    if (retry) {
      await new Promise(resolve => setTimeout(resolve,2000));
      return user === actor ? save(game,score,accuracy,false) : false;
    }
    report('기록 저장 실패 · ' + error.message);
    return false;
  }
}

for (const [id,icon,title,goal,unit,color] of games) {
  const card = button(null,() => {
    if (!user) { openLogin(); return; }
    const actor = user;
    const signal = openModal(title);
    modal.classList.add('game-modal');
    gameGoal.hidden = false;
    gameGoal.replaceChildren(element('b',goal),element('span',unit));
    let shown = false;
    let unstamped = false; // 이번에 처음 성공했는데 아직 도장을 안 찍음
    // 끝난 뒤의 확인 칸. 도장을 찍으면서(처음이면) 바로 나갑니다.
    function finishBar(big,small,first) {
      const leave = button(first ? '도장 찍기' : '확인 · 나가기',async () => {
        leave.disabled = true;
        if (first) await stamp(modal,stampName(id));
        if (signal.aborted) return;
        closeModal();
        if (first && progressOf(completedGames).complete) $('#guestbook').scrollIntoView({behavior:'smooth',block:'center'});
      },'blue');
      const text = element('div',null,'finish-text');
      text.append(element('strong',big));
      if (small) text.append(element('span',small));
      gameCompletion.hidden = false;
      gameCompletion.replaceChildren(text,leave);
      if (body.inert) focusStamp();
    }
    // 게임하던 손에 눌리지 않도록 잠깐 뒤에 초점을 옮깁니다.
    const focusStamp = () => setTimeout(() => {
      if (!signal.aborted) gameCompletion.querySelector('button')?.focus({preventScroll:true});
    },700);
    // playing: 아직 플레이 중이면 축하 글자는 위에 작게, 확인 칸은 화면을 가리지 않게 제목 옆에 둡니다.
    async function complete({playing = false} = {}) {
      if (signal.aborted) playing = false;
      else {
        gameCompletion.classList.toggle('playing',playing);
        if (playing) $('#close').before(gameCompletion);
        else if (gameCompletion.parentElement !== modal) body.after(gameCompletion);
      }
      if (actor !== user || actor.admin) return;
      // 포트폴리오는 별점 뒤에도 피드백을 쓸 수 있도록 내용은 잠그지 않고 ×만 없앱니다.
      if (id !== 'portfolio' && !playing && !signal.aborted && (unstamped || !completedGames.has(id))) {
        setTimeout(() => {
          if (signal.aborted || !(unstamped || pendingGames.has(id))) return;
          lockGame(true);
          if (unstamped) focusStamp();
        });
      }
      if (pendingGames.has(id)) return;
      if (completedGames.has(id)) {
        if (!shown && !signal.aborted) { shown = true; finishBar('성공!','',false); }
        return;
      }
      pendingGames.add(id);
      try {
        const before = progressOf(completedGames).complete;
        const result = await api('experience_complete',{game:id},actor);
        if (actor !== user) return;
        completedGames.add(id);
        if (result?.rewards) profile.rewards = result.rewards;
        updateProgress();
        const progress = progressOf(completedGames);
        const treats = rewardText(result?.fresh ?? []);
        const passed = progress.complete && !before;
        const big = passed ? '이수!' : '체험 완료!';
        const small = (passed || progress.complete ? `체험 ${progress.count}개` : progressText(progress)) + (treats ? ` · ${treats} → 도장 데스크` : '');
        const host = signal.aborted ? document.body : modal;
        if (passed) {
          banner(host,'이수!',treats ? `${treats} → 도장 데스크` : `체험 ${progress.count}개 완료`,{duration:3400,grand:true,playing});
          confetti(host,{count:260,duration:3600});
        } else {
          banner(host,progress.complete ? `체험 ${progress.count}개` : `${progress.steps} / ${REQUIRED}`,`${title} 완료`,{playing});
          confetti(host,{count:90,duration:1800});
        }
        if (!signal.aborted) { shown = unstamped = true; closeButton.hidden = true; finishBar(big,small,true); }
        else report(`${big} ${small}`);
      } catch (error) {
        if (actor !== user) return;
        if (signal.aborted) { report(error.message); return; }
        lockGame(false);
        gameCompletion.hidden = false;
        gameCompletion.replaceChildren(element('span',error.message,'error'),button('완료 다시 저장',() => complete()));
      } finally { if (actor === user) pendingGames.delete(id); }
    }
    launchGame(id,{body,signal,save,api,watchRoom,currentUser:() => user,report,complete});
  },'game-card');
  card.dataset.game = id;
  card.style.setProperty('--chip',color);
  const glyph = element('i',icon);
  glyph.setAttribute('aria-hidden','true');
  const name = element('strong',title);
  if (isMandatory(id)) name.append(element('em','필수','game-required'));
  const target = element('span',null,'game-target');
  target.append(element('b',goal),element('small',unit));
  const done = element('span','✓','game-done');
  done.setAttribute('aria-label','완료');
  done.hidden = true;
  card.append(glyph,done,name,target);
  $('#game-list').append(card);
}

$('#rank').onclick = () => {
  if (!user) { openLogin(); return; }
  const signal = openModal('공유 랭킹');
  const tabs = element('div',null,'row');
  const content = element('div',null,'stack');
  body.append(tabs,content);
  let current;
  async function load(game) {
    const selection = Symbol();
    current = selection;
    for (const control of tabs.children) control.setAttribute('aria-pressed',String(control.dataset.game === game));
    content.replaceChildren(element('p',client ? '불러오는 중…' : 'Supabase를 연결하면 공유 랭킹을 볼 수 있어요.','item muted'));
    if (!client) return;
    try {
      const records = await api('rank',{game});
      if (signal.aborted || current !== selection) return;
      const list = element('ol');
      for (const record of records) list.append(element('li',`${record.name} · ${scoreText(record)}`));
      content.replaceChildren(records.length ? list : element('p','아직 기록이 없습니다.','item muted'));
    } catch (error) {
      if (!signal.aborted && current === selection) content.replaceChildren(element('p',error.message,'item error'));
    }
  }
  for (const [game,title] of Object.entries(recordNames)) {
    const control = button(title, () => load(game));
    control.dataset.game = game;
    tabs.append(control);
  }
  void load('typing');
};

const guestSign = $('#guest-sign');
guestSign.onclick = async () => {
  const actor = user;
  if (!actor || actor.admin || guestSign.disabled) return;
  guestBusy = true;
  updateProgress();
  try {
    await api('guest_sign',{},actor);
    if (actor === user) {
      resetPerson();
      report('방명록에 이름을 남겼습니다. 다음 사람이 시작할 수 있어요.');
      void refreshOnline();
    }
  } catch (error) {
    if (actor === user) report(error.message);
  } finally { guestBusy = false; updateProgress(); }
};

if (!client) {
  const notice = $('#connection');
  notice.hidden = false;
  notice.textContent = connectionHint;
}
resumeVisit();
void refreshOnline();
