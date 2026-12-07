import {button,element} from './ui.js';

// 각 묶음에서 두 문항을 뽑아 한 분야에 치우치지 않도록 합니다.
const topics = {
  '생성형 AI': [
    ['입력 문장을 언어 모델이 나눠 다루는 단위는?','토큰','쿠키','픽셀','토큰은 단어 전체, 단어 일부, 기호 등이 될 수 있어요.'],
    ['AI에 전달하는 질문이나 작업 지시는?','프롬프트','모델','캐시','프롬프트에는 목표, 예시, 원하는 답변 형식도 넣을 수 있어요.'],
    ['AI가 사실과 다른 내용을 그럴듯하게 제시하는 현상은?','할루시네이션','파인튜닝','토큰화','그럴듯한 표현도 출처에서 확인하는 습관이 필요해요.'],
    ['학습된 모델에 새 입력을 넣어 답을 얻는 과정은?','추론','라벨링','데이터 수집','새 질문에 답하거나 새 사진을 분류할 때가 추론 단계예요.'],
    ['한 요청에서 모델이 참고할 수 있는 토큰 범위는?','컨텍스트 창','배치 크기','학습률','질문과 대화 내용이 길면 컨텍스트 창을 더 많이 사용해요.'],
    ['질문 안에 원하는 답변의 예시를 몇 개 넣는 방식은?','퓨샷 프롬프팅','데이터 증강','강화 학습','입력 안에서 예시만 보여 줘도 답변 형식을 안내할 수 있어요.'],
    ['텍스트와 사진 등 여러 형태의 입력을 처리하는 모델은?','멀티모달 모델','이진 분류기','선형 모델','텍스트, 이미지, 음성은 서로 다른 방식의 입력이에요.'],
    ['많은 텍스트를 바탕으로 언어 패턴을 학습한 대형 모델은?','대규모 언어 모델','관계형 데이터베이스','이미지 편집기','대규모 언어 모델은 줄여서 LLM이라고 해요.']
  ],
  '학습과 데이터': [
    ['정답을 붙인 사진으로 강아지와 고양이 분류를 훈련하는 방식은?','지도 학습','비지도 학습','강화 학습','사진과 함께 붙은 정답을 기준으로 모델이 배워요.'],
    ['정답을 붙이지 않은 자료에서 비슷한 묶음을 찾는 방식은?','비지도 학습','지도 학습','프롬프트 작성','정답 라벨 없이 특징이 비슷한 자료를 묶을 수 있어요.'],
    ['행동의 결과로 받는 보상을 이용해 더 나은 행동을 배우는 방식은?','강화 학습','토큰화','회귀 분석','게임에서 보상을 더 많이 받는 행동을 찾아가는 상황을 떠올려 보세요.'],
    ['기존 모델을 특정 작업의 데이터로 추가 학습시키는 기법은?','파인튜닝','정규화','프롬프팅','기존 모델을 출발점으로 삼아 새 작업에 맞게 조정해요.'],
    ['자료에 범주 이름이나 정답을 붙이는 작업은?','라벨링','임베딩','검색','예를 들어 사진에 강아지 또는 고양이라는 이름을 붙여요.'],
    ['사진을 회전하거나 밝기를 바꿔 학습 예시를 늘리는 방법은?','데이터 증강','데이터 압축','결과 요약','원래 라벨을 바꾸지 않는 변형으로 다양한 예시를 만들어요.'],
    ['훈련 자료는 잘 맞히는데 처음 보는 자료에서는 성능이 떨어지는 현상은?','과적합','추론','샘플링','훈련 자료에만 지나치게 맞추면 새로운 자료에 적용하기 어려워요.'],
    ['문장이나 이미지를 비슷한 정도를 계산할 수 있는 숫자 배열로 바꾸면?','임베딩','라벨','출력 형식','임베딩을 비교하면 비슷한 글이나 사진을 찾을 수 있어요.']
  ],
  '모델 평가': [
    ['날씨 자료로 내일의 기온을 숫자로 예측하는 문제는?','회귀','분류','군집화','회귀는 기온처럼 연속적인 숫자를 예측하는 데 쓰여요.'],
    ['메일을 일반 메일과 스팸 중 하나로 고르는 문제는?','분류','회귀','이미지 생성','주어진 범주 중 하나를 고르는 것이 분류예요.'],
    ['모델이 스팸이라고 고른 메일 중 실제 스팸의 비율은?','정밀도','재현율','학습률','정밀도가 높으면 스팸이라고 표시한 판단이 대체로 정확해요.'],
    ['실제 스팸 메일 전체 중 모델이 스팸으로 찾아낸 비율은?','재현율','정밀도','배치 크기','재현율이 높으면 실제 스팸을 놓치는 경우가 적어요.'],
    ['모델이 여러 선택지에 부여한 0~1 사이 값의 한 예는?','예측 확률','파일 크기','정답 라벨','확률이 높아도 그 예측이 반드시 맞는다는 뜻은 아니에요.'],
    ['학습에 쓰지 않은 자료로 최종 성능을 확인할 때 쓰는 세트는?','테스트 세트','훈련 세트','합성 프롬프트','테스트 자료는 최종 평가까지 따로 두는 것이 좋아요.'],
    ['학습 중 여러 설정을 비교해 알맞은 모델을 고르는 데 쓰는 자료는?','검증 세트','테스트 세트','정답 사전','검증 세트로 설정을 고른 뒤 테스트 세트로 한 번 더 평가해요.'],
    ['학습 자료에 사실상 시험 문제가 섞여 성능이 높게 보이는 문제는?','데이터 누출','데이터 증강','결과 압축','시험 답을 미리 본 것처럼 평가가 지나치게 좋아질 수 있어요.']
  ],
  '검색과 동작 방식': [
    ['문장을 토큰으로 나누는 과정은?','토큰화','임베딩 검색','후처리','토큰화 결과가 모델 입력의 기본 단위가 돼요.'],
    ['관련 문서를 먼저 찾아 그 내용을 바탕으로 답을 생성하는 방법의 약자는?','RAG','OCR','CPU','검색 증강 생성은 문서를 찾아 답변을 만들 때 참고해요.'],
    ['사진 속 글자를 찾아 편집 가능한 텍스트로 만드는 기술은?','OCR','RAG','TTS','OCR로 문서 사진에서 글자를 뽑아낼 수 있어요.'],
    ['글로 적힌 문장을 목소리로 읽어 주는 기술의 약자는?','TTS','OCR','GPS','텍스트를 음성으로 바꾼다는 뜻이에요.'],
    ['녹음된 목소리를 글자로 바꾸는 기술은?','음성 인식','음성 합성','이미지 분류','음성 인식은 말한 내용을 받아쓰는 데 사용해요.'],
    ['이미지 속 물체의 종류와 위치를 함께 찾는 작업은?','객체 탐지','텍스트 분류','문서 요약','예를 들어 사진에서 사람과 자전거를 찾아 상자로 표시해요.'],
    ['파일이나 문서의 내용을 짧게 정리하는 작업은?','요약','군집화','토큰화','요약할 때도 원문과 대조해서 핵심 사실이 바뀌지 않았는지 살펴요.'],
    ['검색어와 뜻이 가까운 문서를 찾는 검색은?','의미 검색','정확한 글자 검색','무작위 추출','뜻이 비슷하면 같은 단어를 쓰지 않은 문서도 찾을 수 있어요.']
  ],
  '책임 있는 사용': [
    ['AI 답변의 통계 수치를 보고서에 쓰기 전 가장 알맞은 행동은?','원래 자료에서 수치와 조건을 확인한다','답변이 길면 그대로 쓴다','같은 문장을 복사해 다시 묻는다','수치뿐 아니라 조사 기간과 표본도 같이 확인하세요.'],
    ['친구의 실명과 연락처가 있는 글을 AI로 정리하려면 먼저?','불필요한 개인정보를 지운다','연락처를 다른 곳에 한 번 더 적는다','본문 전체를 먼저 올려 본다','작업에 꼭 필요한 정보만 입력하는 것이 좋아요.'],
    ['특정 집단의 예시가 부족한 자료로 훈련할 때 우려할 점은?','집단에 따라 성능 격차가 생길 수 있다','모든 집단에서 항상 성능이 같아진다','모델의 출력이 무조건 짧아진다','집단마다 실제 평가 결과를 따로 살피면 차이를 확인할 수 있어요.'],
    ['AI가 가짜 출처를 제시했는지 확인하는 방법은?','실제 자료를 열어 제목과 내용을 대조한다','제목이 길면 신뢰한다','쓰기 스타일만 확인한다','자료가 실제로 있어도 AI가 말한 내용이 들어 있는지 확인해야 해요.'],
    ['AI가 만든 그림을 발표에 쓸 때 살필 내용은?','과제의 AI 사용 규칙과 표시 방식','파일의 글자 크기','이미지의 원래 파일명만','수업에서 정한 기준에 따라 사용 여부나 만든 방법을 표시하세요.'],
    ['AI에게 같은 질문을 다시 하면 다른 답이 나올 수 있는 이유는?','여러 후보에서 다음 토큰을 뽑을 수 있어서','입력 문자가 두 배로 복제돼서','모델이 항상 다시 학습되어서','생성 설정에 따라 가능한 표현 중 다른 표현을 선택할 수 있어요.'],
    ['AI 번역이 고유명사를 이상하게 옮겼다면?','원문과 공식 표기를 확인하고 고친다','뜻이 비슷한 아무 단어로 바꾼다','문장을 두 번 번역해 무조건 채택한다','이름과 날짜처럼 작은 오류가 큰 차이를 만들 수 있어요.'],
    ['안전이 중요한 상황에서 모델이 판단을 내릴 때 적절한 방법은?','사람이 근거를 검토하고 최종 판단한다','높은 점수는 언제나 그대로 따른다','결과를 확인하지 않고 자동 실행한다','AI 판단이 틀릴 가능성을 고려해 확인 절차를 둬요.']
  ]
};

export const QUIZ_TOTAL = 10;
export const QUIZ_PASS = 8;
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
      panel.append(element('h3',`${questions.length}문제 중 ${score}문제 정답`),
        element('p',score >= QUIZ_PASS ? '퀴즈를 이수했어요.' : `이수하려면 ${QUIZ_PASS}문제 이상 맞혀야 해요.`));
      if (score >= QUIZ_PASS) complete();
      if (mistakes.length) {
        const review = element('ul',null,'quiz-review');
        for (const mistake of mistakes) {
          const item = element('li');
          item.append(element('strong',mistake.question),element('p','정답 · '+mistake.correct));
          review.append(item);
        }
        panel.append(element('h3','틀린 문제 복습'),review);
      }
      const again = button('새 문제로 다시 풀기',() => { questions=round(); index=0; score=0; mistakes=[]; render(true); },'blue');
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
        feedback.textContent = (right ? '정답이에요. ' : '정답은 '+current.correct+'입니다. ') + current.detail;
        next.hidden = false;
        next.focus();
      });
      options.append(choice);
    }
    if (focus) heading.focus();
  }
  render();
}
