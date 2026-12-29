import {button,element} from './ui.js';

export const AVATARS = ['🐱','🐶','🐰','🦊','🐻','🐼','🐸','🐧','🦉','🐯','🐨','🐹'];
export const STAMPS = [['typing','타자'],['quiz','AI'],['portfolio','포폴'],['flight','비행'],['ten','10초'],['tictactoe','틱택'],['stats','통계'],['omok','오목'],['tetris','블록'],['hex','헥스'],['binary','이진']];
export const stampName = id => STAMPS.find(([key]) => key === id)?.[1] ?? id;
export const REQUIRED = 6;
// 필수 이수 체험: 이 세 개를 포함해 서로 다른 체험을 REQUIRED개 이상 완료해야 이수입니다. 이수 간식은 supabase/snacks.sql의 booth.settle_rewards에서 정합니다.
export const MANDATORY = [['typing','타자 연습'],['quiz','AI 용어 퀴즈'],['portfolio','문정동 포트폴리오']];
export const isMandatory = id => MANDATORY.some(([key]) => key === id);

export function progressOf(games = []) {
  const done = new Set(games);
  const missing = MANDATORY.filter(([id]) => !done.has(id)).map(([,title]) => title);
  const left = Math.max(REQUIRED-done.size,missing.length);
  // steps: 필수가 빠져 있으면 6개를 넘겨도 6/6으로 보이지 않게 센 수
  return {count:done.size,missing,left,complete:left === 0,steps:REQUIRED-left};
}
export function progressText(progress) {
  if (progress.complete) return '이수 완료';
  return `이수까지 ${progress.left}개` + (progress.missing.length ? ` (필수: ${progress.missing.join(', ')})` : '');
}

const today = () => new Date().toLocaleDateString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit'});

// 여권 한 장. data: {student_no,name,avatar,created_at,revisit,games:[],rewards:[]}
export function passportCard(data,{stamps = true} = {}) {
  const card = element('article',null,'passport');
  const cover = element('header',null,'passport-top');
  cover.append(element('span','404 ROOM','passport-brand'),element('span','BOOTH PASSPORT','passport-kind'));
  const page = element('div',null,'passport-page');
  const photo = element('div',data.avatar || '?','passport-photo');
  photo.setAttribute('aria-label','여권 사진');
  const fields = element('dl',null,'passport-fields');
  const issued = data.created_at ? new Date(data.created_at).toLocaleDateString('ko-KR',{year:'numeric',month:'2-digit',day:'2-digit'}) : today();
  for (const [label,value] of [['이름',data.name || '—'],['학번',data.student_no || '—'],['발급일',issued]]) {
    fields.append(element('dt',label),element('dd',value));
  }
  page.append(photo,fields);
  card.append(cover,page);
  if (stamps) {
    const done = new Set(data.games ?? []);
    const grid = element('div',null,'passport-stamps');
    for (const [id,label] of STAMPS) {
      const stamp = element('span',label,(done.has(id) ? 'stamped' : '') + (isMandatory(id) ? ' required' : ''));
      stamp.setAttribute('aria-label',`${label}${isMandatory(id) ? '(필수)' : ''} ${done.has(id) ? '완료' : '미완료'}`);
      grid.append(stamp);
    }
    card.append(grid,element('p',`${progressOf(done).steps} / ${REQUIRED} · ${progressText(progressOf(done))}`,'passport-count'));
    const treats = rewardText(pendingRewards(data.rewards));
    if (treats) card.append(element('p',`받을 간식 · ${treats}`,'passport-rewards'));
  }
  return card;
}

// 내 여권 아래의 「내 데이터 삭제」. 실수로 지우지 않도록 PIN을 다시 묻습니다. erase(pin)이 끝나면 화면은 부른 쪽에서 정리합니다.
export function erasePanel(erase) {
  const box = element('div',null,'erase');
  const closed = () => {
    const open = button('내 데이터 삭제',ask,'erase-open');
    box.replaceChildren(open);
    return open;
  };
  function ask() {
    const form = element('form',null,'stack erase-form');
    form.autocomplete = 'off';
    const label = element('label','4자리 PIN');
    const pin = document.createElement('input');
    Object.assign(pin,{type:'password',inputMode:'numeric',pattern:'[0-9]{4}',maxLength:4,required:true,autocomplete:'off'});
    label.append(pin);
    const error = element('p','','error');
    error.setAttribute('role','status');
    const cancel = button('취소',() => closed().focus());
    const submit = element('button','모두 삭제','danger');
    const row = element('div',null,'row');
    row.append(cancel,submit);
    form.append(element('strong','내 데이터를 모두 지울까요?'),
      element('p','여권, 도장, 게임 기록과 순위, 별점과 피드백, 방명록이 지워져요. 아직 안 받은 간식도 사라지고, 되돌릴 수 없어요.'),
      element('p','다시 가입해도 이미 받은 간식은 또 받을 수 없어요. 그 확인용으로 학번을 알아볼 수 없게 바꾼 표시만 남아요.','muted'),
      label,error,row);
    form.onsubmit = async event => {
      event.preventDefault();
      cancel.disabled = submit.disabled = true;
      error.textContent = '지우는 중…';
      try { await erase(pin.value); }
      catch (failure) {
        cancel.disabled = submit.disabled = false;
        error.textContent = failure.message;
        pin.value = '';
        pin.focus();
      }
    };
    box.replaceChildren(form);
    pin.focus();
  }
  closed();
  return box;
}

export const pendingRewards = (rewards = []) => rewards.filter(reward => !reward.handed_at);

export function rewardText(rewards) {
  const totals = new Map();
  for (const reward of rewards) totals.set(reward.label,(totals.get(reward.label) ?? 0) + reward.quantity);
  return [...totals].map(([label,count]) => `${label} ${count}개`).join(', ');
}

// 처음 화면: 여권 만들기 / 여권 보여 주기
export function passportDesk({body,request,signal,onDone}) {
  const draft = {student_no:'',name:'',avatar:'',password:''};
  const wrap = element('div',null,'passport-desk');
  const talk = element('section',null,'passport-talk');
  const preview = element('div',null,'passport-preview');
  wrap.append(talk,preview);
  body.replaceChildren(wrap);

  function show(lines,content,{card = true} = {}) {
    const speaker = element('div',null,'passport-speaker');
    const face = element('span','>_','passport-mascot');
    face.setAttribute('aria-hidden','true');
    const bubble = element('div',null,'passport-bubble');
    for (const line of [].concat(lines)) bubble.append(element('p',line));
    speaker.append(face,bubble);
    talk.replaceChildren(speaker);
    if (content) talk.append(content);
    preview.replaceChildren(card ? passportCard(draft,{stamps:false}) : '');
    preview.hidden = !card;
    talk.querySelector('input,button')?.focus();
  }

  function ask({lines,field,label,attrs = {},next,back,optional = false}) {
    const form = element('form',null,'passport-form');
    form.autocomplete = 'off';
    const input = document.createElement('input');
    Object.assign(input,{value:draft[field],required:!optional,...attrs});
    input.setAttribute('aria-label',label);
    input.addEventListener('input',() => {
      draft[field] = input.value.trim();
      preview.replaceChildren(passportCard(draft,{stamps:false}));
    });
    const row = element('div',null,'row');
    if (back) row.append(button('이전',back));
    row.append(element('button',optional ? '다음 (건너뛰어도 돼요)' : '다음','blue'));
    form.append(input,row);
    form.onsubmit = event => {
      event.preventDefault();
      draft[field] = input.value.trim();
      next();
    };
    show(lines,form);
  }

  function start() {
    const choices = element('div',null,'passport-choices');
    choices.append(
      button('처음 왔어요 · 여권 만들기',askNumber,'blue'),
      button('여권 있어요 · 들어가기',login)
    );
    show(['어서 오세요, 404 ROOM 출입국 관리소예요!','부스를 둘러보려면 여권이 필요해요. 처음 오셨나요?'],choices,{card:false});
  }

  const askNumber = () => ask({lines:['좋아요, 여권을 만들어 드릴게요.','먼저 학번을 알려 주세요.'],field:'student_no',label:'학번',
    attrs:{inputMode:'numeric',pattern:'[0-9]{3,12}',maxLength:12,placeholder:'예: 10203'},next:askName,back:start});
  const askName = () => ask({lines:[`${draft.student_no}번이군요.`,'이름은 어떻게 되나요?'],field:'name',label:'이름',
    attrs:{maxLength:30,placeholder:'이름'},next:askFace,back:askNumber});

  function askFace() {
    const grid = element('div',null,'passport-faces');
    for (const face of AVATARS) {
      const choice = button(face,() => { draft.avatar = face; askPin(); },'passport-face');
      choice.setAttribute('aria-label',`여권 사진 ${face}`);
      choice.setAttribute('aria-pressed',String(draft.avatar === face));
      choice.onmouseenter = choice.onfocus = () => {
        preview.replaceChildren(passportCard({...draft,avatar:face},{stamps:false}));
      };
      grid.append(choice);
    }
    const row = element('div',null,'row');
    row.append(button('이전',askName));
    const box = element('div',null,'stack');
    box.append(grid,row);
    show([`${draft.name}님, 반가워요!`,'여권 사진은 어떤 얼굴로 할까요?'],box);
  }


  function askPin() {
    const form = element('form',null,'passport-form');
    form.autocomplete = 'off';
    const pin = document.createElement('input');
    Object.assign(pin,{type:'password',inputMode:'numeric',pattern:'[0-9]{4}',maxLength:4,required:true,placeholder:'4자리 PIN',autocomplete:'off'});
    pin.setAttribute('aria-label','4자리 PIN');
    // 두 번 치는 대신 눌러서 확인합니다.
    const peek = button('숫자 보기',() => {
      const hidden = pin.type === 'password';
      pin.type = hidden ? 'text' : 'password';
      peek.textContent = hidden ? '숫자 가리기' : '숫자 보기';
      pin.focus();
    });
    const field = element('div',null,'pin-field');
    field.append(pin,peek);
    const row = element('div',null,'row');
    row.append(button('이전',askFace),element('button','다음','blue'));
    form.append(field,row);
    form.onsubmit = event => {
      event.preventDefault();
      draft.password = pin.value;
      confirm();
    };
    show(['멋진 사진이에요! 마지막으로 여권 비밀번호를 정해요.','다른 PC에서 들어올 때 쓰는 숫자 4자리예요. 꼭 기억해 주세요!'],form);
  }

  function confirm() {
    const row = element('div',null,'row');
    const error = element('p','','error');
    error.setAttribute('role','status');
    const issue = button('이대로 발급',async () => {
      issue.disabled = true;
      error.textContent = '발급 중…';
      try {
        const user = await request('register',{student_no:draft.student_no,name:draft.name,password:draft.password});
        if (signal.aborted) { void request('logout',{},user).catch(() => {}); return; }
        await request('passport',{avatar:draft.avatar},user).catch(() => {});
        draft.password = '';
        stampIssued(user);
      } catch (failure) {
        issue.disabled = false;
        error.textContent = failure.message;
      }
    },'blue');
    row.append(button('처음부터 고치기',askNumber),issue);
    const box = element('div',null,'stack');
    box.append(error,row);
    show(['이렇게 만들어 드릴까요?','여권 내용을 한 번 확인해 주세요.'],box);
  }

  function stampIssued(user) {
    const card = passportCard({...draft},{stamps:true});
    card.append(element('span','발급 완료','passport-issued'));
    preview.replaceChildren(card);
    const go = button('부스 입장하기',() => onDone(user),'blue');
    talk.replaceChildren();
    const speaker = element('div',null,'passport-speaker');
    const bubble = element('div',null,'passport-bubble');
    bubble.append(element('p','여권이 나왔어요! 쾅!'),element('p',`도장 ${REQUIRED}개 = 이수 → 간식 1개`),element('p',`필수 · ${MANDATORY.map(([,title]) => title).join(', ')}`));
    speaker.append(element('span','>_','passport-mascot'),bubble);
    talk.append(speaker,go);
    go.focus();
  }

  function login() {
    const form = element('form',null,'passport-form');
    form.autocomplete = 'off';
    form.innerHTML = '<input name="student_no" inputmode="numeric" pattern="[0-9]{3,12}" maxlength="12" required placeholder="학번" aria-label="학번"><input name="name" maxlength="30" required placeholder="이름" aria-label="이름"><input name="password" type="password" autocomplete="off" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="4자리 PIN" aria-label="4자리 PIN">';
    const error = element('p','','error');
    error.setAttribute('role','status');
    const row = element('div',null,'row');
    const submit = element('button','여권 보여 주기','blue');
    row.append(button('이전',start),submit);
    form.append(error,row);
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      error.textContent = '확인 중…';
      try {
        const user = await request('login',Object.fromEntries(new FormData(form)));
        if (signal.aborted) { void request('logout',{},user).catch(() => {}); return; }
        onDone(user);
      } catch (failure) {
        submit.disabled = false;
        error.textContent = failure.message;
      }
    };
    show(['다시 오셨군요!','여권을 보여 주세요. 학번, 이름, PIN을 확인할게요.'],form,{card:false});
  }

  start();
}
