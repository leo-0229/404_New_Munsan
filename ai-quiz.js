import {button,element} from './ui.js';

// 각 묶음에서 두 문항을 뽑아 한 분야에 치우치지 않도록 합니다.
const topics = {
  '생성형 AI': [
    ['AI에게 하는 질문이나 부탁을 부르는 말은?','프롬프트','모니터','키보드','AI에게 주는 글 = 프롬프트'],
    ['질문하면 글로 대답해 주는 AI는?','챗봇','계산기','프린터','Claude, ChatGPT = 챗봇'],
    ['AI가 틀린 내용을 진짜처럼 말하는 현상은?','할루시네이션','업데이트','다운로드','할루시네이션 = 환각'],
    ['글, 그림, 음악을 새로 만들어 내는 AI는?','생성형 AI','검색창','백신 프로그램','생성 = 새로 만들기'],
    ['좋은 답을 얻기 쉬운 부탁은?','원하는 것을 자세히 쓴 부탁','한 글자만 쓴 부탁','아무 내용도 없는 부탁','자세할수록 정확한 답'],
    ['많은 글을 배워 말을 이어 가는 AI를 줄여서 부르면?','LLM','USB','PDF','LLM = 대규모 언어 모델']
  ],
  '학습과 데이터': [
    ['AI가 배울 때 쓰는 자료를 부르는 말은?','데이터','배터리','케이블','글, 사진, 숫자 모두 데이터'],
    ['컴퓨터가 데이터를 보고 스스로 규칙을 배우는 기술은?','머신러닝','복사하기','화면 캡처','머신러닝 = 기계 학습'],
    ['강아지 사진을 잘 알아보는 AI를 만들려면 필요한 것은?','여러 가지 강아지 사진','빠른 마우스','큰 스피커','다양한 예시 = 더 잘 배움'],
    ['사람의 뇌 신경을 흉내 낸 AI 구조는?','인공신경망','인공위성','인공눈물','신경 세포가 이어진 모양'],
    ['사진에 “고양이”라고 이름표를 붙이는 일은?','라벨링','프린팅','충전','라벨 = 이름표'],
    ['게임에서 점수를 상으로 받으며 배우는 방식은?','강화 학습','받아쓰기','벼락치기','잘하면 보상 → 더 잘하기']
  ],
  '생활 속 AI': [
    ['내가 본 영상과 비슷한 영상을 보여 주는 기능은?','추천 시스템','비행기 모드','화면 밝기','본 기록으로 취향 짐작'],
    ['“오늘 날씨 알려 줘”라고 말하면 대답하는 것은?','AI 스피커','전자레인지','형광등','말을 알아듣는 AI'],
    ['얼굴로 휴대폰 잠금을 푸는 기술은?','얼굴 인식','손전등','진동','얼굴 특징을 비교'],
    ['한국어를 영어로 바꿔 주는 AI 기능은?','번역','알람','녹화','파파고, 구글 번역'],
    ['운전자 대신 자동차가 스스로 달리는 기술은?','자율주행','무선 충전','내비게이션 음성','카메라와 센서로 판단'],
    ['광고 메일을 자동으로 걸러 주는 기능은?','스팸 필터','글꼴 바꾸기','맞춤 배경','메일을 분류하는 AI']
  ],
  'AI가 하는 일': [
    ['말한 내용을 글자로 바꾸는 기술은?','음성 인식','사진 편집','파일 압축','소리 → 글자'],
    ['사진 속에 무엇이 있는지 알아보는 기술은?','이미지 인식','음량 조절','인쇄','사진 → 이름'],
    ['긴 글을 짧게 줄여 주는 기능은?','요약','확대','복사','핵심만 남기기'],
    ['“노을 지는 바다”라고 쓰면 그림이 나오는 AI는?','그림 생성 AI','계산기 앱','타이머 앱','글 → 그림'],
    ['스스로 움직이며 일하는 기계는?','로봇','책상','액자','AI가 두뇌 역할'],
    ['바둑 기사 이세돌과 대결한 AI의 이름은?','알파고','알파카','알파벳송','2016년, 알파고 4승 1패']
  ],
  '책임 있는 사용': [
    ['AI가 알려 준 내용을 숙제에 쓰기 전에 할 일은?','사실인지 확인하기','무조건 믿기','눈 감고 붙여 넣기','AI도 틀릴 수 있음'],
    ['AI에게 알려 주면 안 되는 것은?','친구의 전화번호','오늘의 기분','좋아하는 색','개인정보 입력 금지'],
    ['AI로 만든 가짜 얼굴 영상을 부르는 말은?','딥페이크','딸기케이크','스크린샷','남의 얼굴 합성 = 범죄가 될 수 있음'],
    ['AI가 써 준 글을 냈다면 알맞은 행동은?','AI를 썼다고 밝히기','모른 척하기','친구가 썼다고 하기','규칙 확인 + 표시'],
    ['중요한 결정은 마지막에 누가 해야 할까?','사람','AI 혼자','아무도 안 함','AI = 도우미, 결정 = 사람'],
    ['한쪽으로 치우친 데이터로 배운 AI는?','치우친 답을 할 수 있다','항상 공평하다','전기를 안 쓴다','치우침 = 편향']
  ]
};

export const QUIZ_TOTAL = 10;
export const QUIZ_PASS = 6;
const previousByTopic = new Map();

function shuffled(items) {
  const copy = [...items];
  for (let i=copy.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [copy[i],copy[j]] = [copy[j],copy[i]];
  }
  return copy;
}

function round() {
  return shuffled(Object.entries(topics).flatMap(([topic,items]) => {
    const recent = previousByTopic.get(topic) || [];
    const chosen = shuffled(items.filter(item=>!recent.includes(item))).slice(0,2);
    previousByTopic.set(topic,chosen);
    return chosen.map(([question,correct,wrong1,wrong2,detail]) => ({
      topic,question,correct,detail,options:shuffled([correct,wrong1,wrong2])
    }));
  }));
}

export function quiz({body,complete}) {
  let questions = round();
  let index = 0, score = 0, mistakes = [];
  function render(focus = false) {
    const panel = element('div',null,'stack');
    body.replaceChildren(panel);
    if (index === questions.length) {
      const total = element('p',null,'big-score');
      total.append(element('b',score),element('span',`/ ${questions.length}`));
      panel.append(total,element('p',score >= QUIZ_PASS ? '통과!' : `${QUIZ_PASS}개부터 통과`,'big-line'));
      if (score >= QUIZ_PASS) complete();
      if (mistakes.length) {
        const review = element('ul',null,'quiz-review');
        for (const mistake of mistakes) {
          const item = element('li');
          item.append(element('strong',mistake.question),element('p','정답 · '+mistake.correct));
          review.append(item);
        }
        panel.append(element('h3','오답 노트'),review);
      }
      const again = button('다시 풀기',() => { questions=round(); index=0; score=0; mistakes=[]; render(true); },'blue');
      panel.append(again);
      if (focus) again.focus();
      return;
    }
    const current = questions[index];
    const heading = element('h3',current.question);
    heading.tabIndex = -1;
    const options = element('div',null,'stack');
    const feedback = element('p');
    feedback.setAttribute('role','status');
    const next = button(index+1 === questions.length ? '결과 보기' : '다음 문제',() => { index++; render(true); },'blue');
    next.hidden = true;
    panel.append(element('p',`${index+1} / ${questions.length} · ${current.topic} · 정답 ${score}개`,'eyebrow'),
      heading,options,feedback,next);
    for (const text of current.options) {
      const choice = button(text,() => {
        const right = text === current.correct;
        if (right) score++;
        else mistakes.push(current);
        for (const control of options.children) {
          control.disabled = true;
          if (control.textContent === current.correct) control.classList.add('quiz-correct');
        }
        feedback.textContent = (right ? '정답! ' : '오답 · ') + current.detail;
        next.hidden = false;
        next.focus();
      });
      options.append(choice);
    }
    if (focus) heading.focus();
  }
  render();
}
