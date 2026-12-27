// 화면을 다시 그릴 때 바뀐 것만 고치는 데 쓰는 것. 트랙 화면(arranger.js)과 콘솔(console.js)이 함께 쓴다.

/** HTML 한 조각을 화면 요소로 만든다. */
export const elementOf = (html) => {
  const box = document.createElement('template');
  box.innerHTML = html;
  return box.content.firstElementChild;
};

/**
 * parent의 내용을 nodes로 바꾼다. 이미 들어 있는 것은 빼지 않고 제자리에 둔다.
 * 뺐다가 다시 넣으면 입력 칸에 적던 글의 커서가 사라지고, 브라우저가 그 안을 모두 다시 배치해야 한다.
 */
export const fill = (parent, nodes) => {
  const kept = new Set(nodes);
  [...parent.childNodes].forEach((node) => { if (!kept.has(node)) node.remove(); });
  let at = parent.firstChild;
  nodes.forEach((node) => {
    if (node === at) at = at.nextSibling;
    else parent.insertBefore(node, at);
  });
};
