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

export const recordNames = {typing:'타자 연습',flight:'플래피 비행',lotto:'로또 최소 횟수'};
export function scoreText(record) {
  const score = record.score.toLocaleString('ko-KR');
  if (record.game === 'typing') return `분당 ${score}자 · 정확도 ${record.accuracy}%`;
  return score + (record.game === 'lotto' ? '회' : '점');
}
