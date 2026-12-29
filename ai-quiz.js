import {button,element} from './ui.js';

// 각 묶음에서 두 문항을 뽑아 한 분야에 치우치지 않도록 합니다.
const topics = {
  '생성형 AI': [
    ['AI에게 하는 질문이나 부탁을 부르는 말은?','프롬프트','알고리즘','피드백','AI에게 주는 글 = 프롬프트'],
    ['Claude, ChatGPT처럼 대화하며 답하는 AI는?','챗봇','검색 엔진','백신 프로그램','대화 + 로봇 = 챗봇'],
    ['AI가 틀린 내용을 진짜처럼 말하는 현상은?','할루시네이션','라벨링','딥페이크','할루시네이션 = 환각'],
    ['글, 그림, 음악을 새로 만들어 내는 AI는?','생성형 AI','추천 시스템','스팸 필터','생성 = 새로 만들기'],
    ['가장 좋은 답을 얻기 쉬운 부탁은?','중1 수준으로 세 줄 요약해 줘','요약해 줘','잘 좀 해 줘','대상 + 길이 = 정확한 답'],
    ['많은 글을 배워 말을 이어 가는 AI를 줄여서 부르면?','LLM','GPS','CPU','LLM = 대규모 언어 모델']
  ],
  '학습과 데이터': [
    ['AI가 배울 때 쓰는 자료를 부르는 말은?','학습 데이터','프롬프트','운영 체제','글, 사진, 숫자 모두 데이터'],
    ['컴퓨터가 데이터를 보고 스스로 규칙을 배우는 기술은?','머신러닝','코딩','클라우드','머신러닝 = 기계 학습'],
    ['강아지를 잘 알아보는 AI를 만들려면 어떤 사진이 좋을까?','종류와 각도가 다양한 사진','같은 강아지 사진 여러 장','가장 귀여운 사진 한 장','다양한 예시 = 더 잘 배움'],
    ['사람의 뇌 신경을 흉내 낸 AI 구조는?','인공신경망','데이터베이스','와이파이 공유기','신경 세포가 이어진 모양'],
    ['사진에 “고양이”라고 정답을 붙이는 일은?','라벨링','프로그래밍','업로드','라벨 = 이름표'],
    ['점수를 보상으로 받으며 배우는 방식은?','강화 학습','지도 학습','암기 학습','잘하면 보상 → 더 잘하기']
  ],
  '생활 속 AI': [
    ['내가 본 영상과 비슷한 영상을 보여 주는 기능은?','추천 시스템','얼굴 인식','음성 인식','본 기록으로 취향 짐작'],
    ['AI 스피커가 가장 먼저 해야 하는 일은?','말소리를 글자로 바꾸기','얼굴 찾기','사진 분류하기','음성 인식 → 뜻 파악 → 대답'],
    ['얼굴로 휴대폰 잠금을 푸는 기술은?','얼굴 인식','음성 인식','위치 추적','얼굴 특징을 비교'],
    ['파파고가 하는 일은?','번역','길 찾기','영상 추천','한 언어 → 다른 언어'],
    ['자율주행차가 주변을 알아보는 데 쓰는 것은?','카메라와 센서','스피커와 키보드','에어컨과 라디오','보고 → 판단 → 운전'],
    ['광고 메일을 자동으로 걸러 주는 기능은?','스팸 필터','추천 시스템','자동 완성','메일을 분류하는 AI']
  ],
  'AI가 하는 일': [
    ['말한 내용을 글자로 바꾸는 기술은?','음성 인식','음성 합성','이미지 인식','소리 → 글자'],
    ['사진 속에 무엇이 있는지 알아보는 기술은?','이미지 인식','이미지 생성','사진 압축','사진 → 이름'],
    ['긴 글에서 핵심만 짧게 줄이는 기능은?','요약','번역','맞춤법 검사','핵심만 남기기'],
    ['글로 설명하면 그림을 그려 주는 AI는?','이미지 생성 AI','이미지 인식 AI','음성 인식 AI','글 → 그림'],
    ['글자를 사람 목소리로 읽어 주는 기술은?','음성 합성','음성 인식','기계 번역','글자 → 소리'],
    ['바둑 기사 이세돌과 대결한 AI의 이름은?','알파고','딥블루','왓슨','2016년, 알파고 4승 1패']
  ],
  '책임 있는 사용': [
    ['AI가 알려 준 내용을 숙제에 쓰기 전에 할 일은?','다른 자료로 사실 확인하기','AI에게 “맞지?”라고 묻기','말투만 바꾸기','AI도 틀릴 수 있음'],
    ['AI에게 입력하면 안 되는 것은?','친구의 전화번호','수학 개념 질문','좋아하는 책 제목','개인정보 입력 금지'],
    ['AI로 남의 얼굴을 합성한 가짜 영상은?','딥페이크','딥러닝','애니메이션','남의 얼굴 합성 = 범죄가 될 수 있음'],
    ['AI의 도움을 받은 글을 낼 때 알맞은 행동은?','AI를 썼다고 밝히기','고친 부분만 숨기기','물어볼 때까지 말 안 하기','규칙 확인 + 표시'],
    ['중요한 결정은 마지막에 누가 해야 할까?','사람','가장 최신 AI','답이 빠른 AI','AI = 도우미, 결정 = 사람'],
    ['한쪽으로 치우친 데이터로 배운 AI는?','치우친 답을 할 수 있다','스스로 공평해진다','배우기를 멈춘다','치우침 = 편향']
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
    const panel = element('div',null,'stack quiz');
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
    // 정답 설명과 다음 단추의 자리를 미리 비워 두어, 답을 골라도 칸이 밀리지 않습니다.
    const feedback = element('p','','quiz-feedback');
    feedback.setAttribute('role','status');
    const next = button(index+1 === questions.length ? '결과 보기' : '다음 문제',() => { index++; render(true); },'blue');
    next.style.visibility = 'hidden';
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
          else if (control === choice) control.classList.add('quiz-wrong');
        }
        feedback.textContent = (right ? '정답! ' : '오답 · ') + current.detail;
        next.style.visibility = '';
        next.focus({preventScroll:true});
      });
      options.append(choice);
    }
    if (focus) heading.focus();
  }
  render();
}
