// 도장 데스크와 방명록 트리가 관리자 로그인 하나를 같이 씁니다. 비밀번호가 아니라 임시 토큰만 이 브라우저에 두고,
// 로그아웃하거나 서버에서 만료되면(최대 8시간) 지웁니다.
const STORE = 'booth-admin-session';

export function readAdmin() {
  try { return JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { return null; }
}
export function saveAdmin(session) { localStorage.setItem(STORE,JSON.stringify(session)); }
// 다른 탭이 그새 새로 로그인했다면 그 로그인은 남깁니다.
export function forgetAdmin(session) {
  if (!session || readAdmin()?.token === session.token) localStorage.removeItem(STORE);
}
export function watchAdmin(changed) {
  window.addEventListener('storage',event => { if (event.key === STORE || event.key === null) changed(readAdmin()); });
}
