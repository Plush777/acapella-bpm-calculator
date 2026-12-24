// 스크립트가 만드는 한국어 글. 화면에 늘 있는 한국어 글은 index.html에 있다.
// keep-all이어도 '%'와 한글 사이에서는 줄이 바뀌므로, 붙여 두는 글자(\u2060)를 넣어 '108.96%로'가 쪼개지지 않게 한다.
export default {
  'demo.play': '들어 보기',
  'demo.stop': '멈추기',
  'demo.match': '아카펠라 길이를 {ratio}%\u2060로 맞추면 끝까지 딱 맞아요.',
  'demo.same': '두 BPM이 같아서 그대로 합치면 돼요.',
  'demo.ahead': '그대로 합치면 {bars}마디 끝에서 아카펠라가 {sec}초 먼저 끝나요.',
  'demo.behind': '그대로 합치면 {bars}마디 끝에서 아카펠라가 {sec}초 늦게 끝나요.',
};
