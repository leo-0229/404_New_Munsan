import {button,element} from './ui.js';
import {profiles,timeline,surprises} from './school-scenes.js';

export const SCHOOL_TARGET = 60;
export const SCHOOL_STAGES = timeline.length;
const meters = [['energy','체력'],['project','준비'],['friends','관계']];
const sample = items => items[Math.floor(Math.random() * items.length)];
const clamp = value => Math.max(0,Math.min(100,value));
const endings = {
  'energy+project':['차분한 발표자','기운을 남겨 두고 준비한 시연까지 마쳤어요.'],
  'energy+friends':['함께 걷는 축제','친구들과 힘을 나누며 여유 있게 하루를 보냈어요.'],
  'project+friends':['든든한 팀','함께 준비한 만큼 팀 시연을 자신 있게 마무리했어요.'],
  'energy+project+friends':['균형 잡힌 하루','체력도 지키고 시연도 준비하며 친구들과 축제를 마쳤어요.']
};
let previousRole;
let previousScenes = [];

export function schoolDay({body,complete}) {
  let profile, scenes, stage, history, remaining;
  function start() {
    const role = sample(profiles.filter(item => item !== previousRole));
    previousRole = role;
    const [name,place,energy,project,friends] = role;
    profile = {name,place,energy,project,friends};
    scenes = timeline.map(([time,variants],i) => [time,sample(variants.filter(item=>item !== previousScenes[i]))]);
    previousScenes = scenes.map(([,scene])=>scene);
    stage = 0;
    history = [];
    remaining = [...surprises];
    render();
  }

  function render() {
    const day = element('div',null,'school-day stack');
    const content = element('section',null,'panel stack');
    day.append(content);
    body.replaceChildren(day);
    if (!profile) {
      content.append(element('h3','축제 날, 나는 어떤 학생일까?'),
        element('p',`무작위 역할로 시작해 ${SCHOOL_STAGES}번의 선택을 하세요. 하루를 마칠 때 체력·준비·관계 중 두 항목을 ${SCHOOL_TARGET} 이상으로 유지하면 이수할 수 있어요.`),
        button('오늘의 역할 뽑기',start,'blue'));
      return;
    }
    content.append(element('p',`${profile.name} · ${profile.place} · ${Math.min(stage+1,SCHOOL_STAGES)} / ${SCHOOL_STAGES}`,'eyebrow'));
    const scores = element('div',null,'school-meters');
    for (const [key,label] of meters) {
      const group = element('div',null,'stack');
      const meter = document.createElement('progress');
      meter.max = 100;
      meter.value = profile[key];
      meter.setAttribute('aria-label',label);
      group.append(element('p',`${label} ${profile[key]}`),meter);
      scores.append(group);
    }
    content.append(scores);
    if (stage === scenes.length) {
      const reached = meters.filter(([key]) => profile[key] >= SCHOOL_TARGET).map(([key])=>key);
      const [title,summary] = endings[reached.join('+')] ?? ['다음 축제를 위한 메모','다음엔 아직 덜 챙긴 항목을 돌보는 선택도 해 보세요.'];
      content.append(element('h3','나의 축제 일기 · '+title),element('p',summary),
        element('p',`${SCHOOL_TARGET}점 이상 항목 ${reached.length} / 2 · ${reached.length >= 2 ? '이수 달성' : '이수 미달'}`),
        button('새로운 역할로 다시 하기',start));
      if (reached.length >= 2) complete();
    } else {
      const [time,[title,prompt,choices]] = scenes[stage];
      const heading = element('h3',`${time} · ${title}`);
      heading.tabIndex = -1;
      content.append(heading,element('p',prompt));
      for (const [label,delta,consequence] of choices) {
        const hints = delta.flatMap((value,i) => value ? [`${meters[i][1]} ${value > 0 ? '+' : '−'}${Math.abs(value)}`] : []);
        const choice = button(label,() => {
          meters.forEach(([key],i) => { profile[key] = clamp(profile[key]+delta[i]); });
          let result = consequence;
          if (remaining.length && Math.random() < 0.42) {
            const surprise = sample(remaining);
            remaining = remaining.filter(item=>item !== surprise);
            const [message,key,value] = surprise;
            profile[key] = clamp(profile[key]+value);
            result += ` ${message} (${meters.find(([id])=>id === key)[1]} ${value > 0 ? '+' : '−'}${Math.abs(value)})`;
          }
          history.unshift(`${time} · ${result}`);
          stage++;
          render();
        },'school-choice');
        choice.append(element('small',hints.join(' · '),'muted'));
        content.append(choice);
      }
      heading.focus({preventScroll:true});
    }
    if (history.length) {
      const log = element('section',null,'panel');
      const list = element('ul');
      for (const event of history) list.append(element('li',event));
      log.append(element('h3','오늘의 기록'),list);
      day.append(log);
    }
  }
  render();
}
