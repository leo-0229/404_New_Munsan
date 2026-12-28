export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function button(text, handler, className) {
  const node = element('button',text,className);
  node.type = 'button';
  node.onclick = handler;
  return node;
}

export const recordNames = {typing:'타자 연습',flight:'플래피 비행',ten:'10초 맞추기',lotto:'로또 최소 횟수'};
// 10초 맞추기 점수는 10초와의 차이(1/1000초)입니다.
export const tenText = score => score ? `±${(score/1000).toFixed(3)}초` : '10.000초 딱!';
export function scoreText(record) {
  const score = record.score.toLocaleString('ko-KR');
  if (record.game === 'typing') return `${score}타 · ${record.accuracy}%`;
  if (record.game === 'ten') return tenText(record.score);
  return score + (record.game === 'lotto' ? '회' : '개');
}
