import {button,element} from './ui.js';
import {profiles,timeline,surprises,commutes,sleeps,talents,moments} from './school-scenes.js';

export const SCHOOL_TARGET = 60;
export const SCHOOL_STAGES = timeline.length;
const meters = [['energy','체력'],['project','준비'],['friends','관계']];
const DAY_START = 7*60+40;
const DAY_END = 17*60;
const MINUTE_MS = 260;
const sample = items => items[Math.floor(Math.random() * items.length)];
const weighted = items => {
  let roll = Math.random() * items.reduce((sum,item) => sum + item[1],0);
  return items.find(item => (roll -= item[1]) < 0) ?? items.at(-1);
};
const clamp = value => Math.max(0,Math.min(100,value));
const minutes = time => { const [h,m] = time.split(':').map(Number); return h*60+m; };
const hhmm = value => `${String(Math.floor(value/60)).padStart(2,'0')}:${String(value%60).padStart(2,'0')}`;
const ro = word => { const code = word.charCodeAt(word.length-1)-0xac00; const final = code >= 0 && code < 11172 ? code % 28 : 0; return word + (final && final !== 8 ? '으로' : '로'); };
const signed = value => (value > 0 ? '+' : '−') + Math.abs(value);
const meterName = key => meters.find(([id]) => id === key)[1];
const endings = {
  'energy+project':['차분한 발표자','기운을 남겨 두고 준비한 시연까지 마쳤어요.'],
  'energy+friends':['함께 걷는 축제','친구들과 힘을 나누며 여유 있게 하루를 보냈어요.'],
  'project+friends':['든든한 팀','함께 준비한 만큼 팀 시연을 자신 있게 마무리했어요.'],
  'energy+project+friends':['균형 잡힌 하루','체력도 지키고 시연도 준비하며 친구들과 축제를 마쳤어요.']
};
let previousRole;
let lived = 0;

export function schoolDay({body,signal,complete}) {
  let me, scenes, events, clock, log, picks, frame = 0, last = 0, carry = 0, speed = 1, paused = false, waiting = null;
  const root = element('div',null,'life stack');
  body.replaceChildren(root);
  signal.addEventListener('abort',() => cancelAnimationFrame(frame),{once:true});

  function intro() {
    cancelAnimationFrame(frame);
    const card = element('section',null,'life-intro panel stack');
    card.append(
      element('p','문산의 하루','eyebrow'),
      element('h3','오늘, 문산의 학생 한 명이 되어 봅니다.'),
      element('p','어느 반, 어떤 성격으로 하루를 시작할지는 고를 수 없어요. 시간은 저절로 흐르고, 일은 확률대로 일어납니다. 중요한 순간에는 시계가 멈추고 당신이 고릅니다.'),
      element('p',`${SCHOOL_STAGES}번의 선택을 지나 하교할 때 체력·준비·관계 중 두 항목이 ${SCHOOL_TARGET} 이상이면 이수예요.`,'muted')
    );
    if (lived) card.append(element('p',`이 화면에서 살아 본 하루 ${lived}번`,'muted'));
    const go = button('등교하기',born,'blue life-start');
    card.append(go);
    root.replaceChildren(card);
    go.focus();
  }

  function born() {
    const role = sample(profiles.filter(item => item !== previousRole));
    previousRole = role;
    const [name,place,energy,project,friends] = role;
    const commute = weighted(commutes), sleep = weighted(sleeps), talent = weighted(talents);
    me = {name,place,energy,project,friends,facts:[]};
    for (const fact of [sleep,commute,talent]) {
      const [text,share,...delta] = fact;
      meters.forEach(([key],i) => { me[key] = clamp(me[key] + delta[i]); });
      me.facts.push([text,share]);
    }
    me.className = `${1+Math.floor(Math.random()*3)}학년 ${1+Math.floor(Math.random()*7)}반`;
    scenes = timeline.map(([time,variants]) => ({at:minutes(time),time,scene:sample(variants)}));
    const pool = [...surprises].sort(() => Math.random() - .5).slice(0,5);
    events = [
      ...moments.filter(() => Math.random() < .7).map(([at,text,key,value]) => ({at,text,key,value})),
      ...pool.map(([text,key,value]) => ({at:DAY_START+20+Math.floor(Math.random()*(DAY_END-DAY_START-40)),text,key,value}))
    ].sort((a,b) => a.at - b.at);
    clock = DAY_START;
    log = [];
    picks = [];
    speed = 1; paused = false; waiting = null; carry = 0;
    reveal();
  }

  function reveal() {
    const card = element('section',null,'life-intro panel stack');
    card.append(element('p','오늘의 나','eyebrow'),element('h3',`${me.className} · ${me.name}`));
    const list = element('ul',null,'life-facts');
    list.append(element('li',`${me.place}에서 하루를 시작해요.`));
    for (const [text,share] of me.facts) {
      const item = element('li',text);
      item.append(element('small',` 학생 100명 중 ${share}명`,'muted'));
      list.append(item);
    }
    card.append(list,stats(),button('하루 시작',run,'blue life-start'));
    root.replaceChildren(card);
    card.querySelector('.life-start').focus();
  }

  function stats() {
    const box = element('div',null,'school-meters');
    for (const [key,label] of meters) {
      const group = element('div',null,'stack');
      const meter = document.createElement('progress');
      meter.max = 100;
      meter.value = me[key];
      meter.setAttribute('aria-label',label);
      const text = element('p',`${label} ${me[key]}`);
      if (me[key] >= SCHOOL_TARGET) text.classList.add('life-ok');
      group.append(text,meter);
      box.append(group);
    }
    return box;
  }

  let view;
  function run() {
    view = {
      time:element('strong',hhmm(clock),'life-clock'),
      bar:element('i',null,'life-progress'),
      stats:element('div'),
      stage:element('div',null,'life-stage'),
      feed:element('ol',null,'life-feed'),
      pause:button('일시정지',() => { paused = !paused; controls(); }),
      fast:button('빠르게 ×3',() => { speed = speed === 1 ? 3 : 1; controls(); })
    };
    const head = element('div',null,'life-head');
    const who = element('p',`${me.className} · ${me.name} · ${me.place}`,'eyebrow');
    const bar = element('span',null,'life-track');
    bar.append(view.bar);
    const buttons = element('div',null,'row');
    buttons.append(view.pause,view.fast);
    head.append(view.time,element('div',null,'stack'),buttons);
    head.children[1].append(who,bar);
    const side = element('section',null,'panel life-log');
    side.append(element('h3','오늘의 기록'),view.feed);
    const mainCol = element('div',null,'stack');
    mainCol.append(view.stats,view.stage);
    const grid = element('div',null,'life-grid');
    grid.append(mainCol,side);
    root.replaceChildren(head,grid);
    note(`${hhmm(clock)}`,`${me.className} ${ro(me.name)} 하루를 시작했어요.`);
    refresh();
    controls();
    last = performance.now();
    frame = requestAnimationFrame(tick);
  }

  function controls() {
    view.pause.textContent = paused ? '계속' : '일시정지';
    view.pause.disabled = view.fast.disabled = Boolean(waiting);
    view.fast.setAttribute('aria-pressed',String(speed > 1));
  }

  function refresh() {
    view.time.textContent = hhmm(clock);
    view.bar.style.width = `${(clock-DAY_START)/(DAY_END-DAY_START)*100}%`;
    view.stats.replaceChildren(stats());
    if (!waiting) {
      const next = scenes[picks.length];
      view.stage.replaceChildren(element('p',paused ? '잠시 멈췄어요.' : next ? `시간이 흐르고 있어요… 다음 순간 ${next.time}` : '하교 시간이 다가와요…','life-waiting'));
    }
  }

  function note(time,text,delta) {
    const item = element('li');
    item.append(element('time',time),element('span',text));
    if (delta) item.append(element('small',delta,!delta.includes('−') ? 'up' : delta.includes('+') ? '' : 'down'));
    view.feed.prepend(item);
    log.push(text);
  }

  function tick(now) {
    const dt = Math.min(200,now-last);
    last = now;
    if (!paused && !waiting) {
      carry += dt * speed;
      while (carry >= MINUTE_MS && !waiting && clock < DAY_END) {
        carry -= MINUTE_MS;
        clock++;
        for (const event of events.filter(item => item.at === clock)) {
          if (event.key) {
            me[event.key] = clamp(me[event.key] + event.value);
            note(hhmm(clock),event.text,`${meterName(event.key)} ${signed(event.value)}`);
          } else note(hhmm(clock),event.text);
        }
        const scene = scenes[picks.length];
        if (scene && clock >= scene.at) ask(scene);
      }
      refresh();
      if (clock >= DAY_END) { finish(); return; }
    }
    frame = requestAnimationFrame(tick);
  }

  function ask(scene) {
    waiting = scene;
    controls();
    const [title,prompt,choices] = scene.scene;
    const card = element('section',null,'panel stack life-choice');
    const heading = element('h3',`${scene.time} · ${title}`);
    heading.tabIndex = -1;
    card.append(element('p',`선택 ${picks.length+1} / ${SCHOOL_STAGES} · 시계가 멈췄어요`,'eyebrow'),heading,element('p',prompt));
    for (const [label,delta,consequence] of choices) {
      const hints = delta.flatMap((value,i) => value ? [`${meters[i][1]} ${signed(value)}`] : []);
      const choice = button(label,() => {
        meters.forEach(([key],i) => { me[key] = clamp(me[key]+delta[i]); });
        picks.push({label,consequence});
        note(scene.time,consequence,hints.join(' · '));
        waiting = null;
        controls();
        refresh();
        last = performance.now();
      },'school-choice');
      choice.append(element('small',hints.join(' · '),'muted'));
      card.append(choice);
    }
    view.stage.replaceChildren(card);
    heading.focus({preventScroll:true});
  }

  function finish() {
    cancelAnimationFrame(frame);
    lived++;
    note(hhmm(DAY_END),'종이 울리고 하교했어요.');
    const reached = meters.filter(([key]) => me[key] >= SCHOOL_TARGET).map(([key]) => key);
    const [title,summary] = endings[reached.join('+')] ?? ['다음 축제를 위한 메모','다음엔 아직 덜 챙긴 항목을 돌보는 선택도 해 보세요.'];
    const story = [
      `${me.className} ${ro(me.name)} ${me.place}에서 하루를 시작했어요.`,
      ...me.facts.map(([text]) => text + '.'),
      ...picks.map(({consequence}) => consequence),
      `${hhmm(DAY_END)}에 하교했어요. ${summary}`
    ].join(' ');
    const card = element('section',null,'panel stack life-end');
    card.append(element('p','오늘 하루의 기록','eyebrow'),element('h3',title),stats(),element('p',story,'life-story'));
    const passed = reached.length >= 2;
    card.append(element('p',`${SCHOOL_TARGET}점 이상 항목 ${reached.length} / 2 · ${passed ? '이수 달성' : '이수 미달'}`,passed ? 'life-ok' : 'error'));
    const form = element('form',null,'row life-quote');
    const input = document.createElement('input');
    input.maxLength = 60;
    input.placeholder = '오늘 하루를 한 줄로 남긴다면?';
    input.setAttribute('aria-label','오늘 하루 한 줄 소감');
    form.append(input,element('button','남기기'));
    form.onsubmit = event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      form.replaceWith(element('blockquote',`“${text}”`,'life-saying'));
    };
    card.append(form,button('다른 학생으로 다시 살기',intro,'blue'));
    view.stage.replaceChildren(card);
    view.pause.disabled = view.fast.disabled = true;
    if (passed) complete();
  }

  intro();
}
