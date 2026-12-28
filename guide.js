// 첫 가이드 화면: 부스에서 무엇을 하고 간식을 어떻게 받는지 한눈에 보여 줍니다.
// 간식 기준을 바꾸면(supabase/snacks.sql) 아래 BONUS 글도 같이 고쳐 주세요.
import {button,element} from './ui.js';
import {MANDATORY,REQUIRED} from './passport.js';

const FREE = REQUIRED-MANDATORY.length;
const BONUS = [
  ['타자 300타 + 정확도 85%','초코바 1개'],
  ['타자·비행 부스 신기록','초코바 3개'],
  ['정확히 10.000초','페레로로쉐']
];

export function boothGuide({body,member,onStart}) {
  const wrap = element('div',null,'booth-guide');
  const steps = element('ol',null,'guide-steps');
  function step(title,note,extra) {
    const item = element('li');
    const number = element('b',String(steps.children.length+1));
    number.setAttribute('aria-hidden','true');
    item.append(number,element('strong',title),element('small',note));
    if (extra) item.append(extra);
    steps.append(item);
  }
  const stamps = element('div',null,'guide-stamps');
  for (const [,title] of MANDATORY) stamps.append(element('span',title,'must'));
  for (let n = 0; n < FREE; n++) stamps.append(element('span','자유'));
  if (!member) step('여권 만들기','학번, 이름, 숫자 4자리 PIN');
  step(`체험 ${REQUIRED}개 이상`,`필수 ${MANDATORY.length}개 + 자유 ${FREE}개 이상`,stamps);
  step('방명록에 이름 남기기','트리에 내 이름이 걸려요');
  step('쌤 자리에서 간식 받기','학번과 이름을 말해 주세요');

  const bonus = element('dl',null,'guide-bonus');
  for (const [how,what] of BONUS) {
    const box = element('div');
    box.append(element('dt',how),element('dd',what));
    bonus.append(box);
  }
  const more = element('section');
  more.append(element('h3','잘하면 간식 더!'),bonus);
  const start = button(member ? '체험 고르러 가기' : '여권 만들고 시작하기',onStart,'blue');
  wrap.append(steps,more,start);
  body.replaceChildren(wrap);
  start.focus({preventScroll:true});
}
