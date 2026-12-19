// 소개 페이지와 다운로드 페이지의 언어 바꾸기. 처음은 늘 한국어이고, 고른 언어는 이 브라우저에 기억한다.
// 한국어 글은 각 페이지의 HTML에 있다. 처음 한 번 그대로 모아 두었다가 한국어로 돌아올 때 쓴다.
// 번역은 따로 받지 않고 모두 함께 담는다(합쳐서 9KB쯤). 따로 받으면 첫 화면보다 늦게 와서 새로고침할 때마다 빈 화면이 먼저 보인다.

import en from './i18n/en.js';
import ja from './i18n/ja.js';
import ko from './i18n/ko.js';
import zhHans from './i18n/zh-hans.js';
import zhHant from './i18n/zh-hant.js';

const KEY = 'wavmix-lang';
const META = document.body.dataset.meta ?? 'meta';   // 탭 제목과 설명의 번역 이름. 페이지마다 다르다.

const description = document.querySelector('meta[name="description"]');
const texts = [...document.querySelectorAll('[data-i18n]')].map((el) => ({
  el,
  key: el.dataset.i18n,
  korean: [...el.childNodes].map((node) => node.cloneNode(true)),
}));
// data-i18n-attr="alt:flow.shot" = alt 속성에 flow.shot 글을 넣는다.
const attrs = [...document.querySelectorAll('[data-i18n-attr]')].map((el) => {
  const [name, key] = el.dataset.i18nAttr.split(':');
  return { el, name, key };
});

const korean = {
  ...ko,
  [`${META}.title`]: document.title,
  [`${META}.description`]: description.content,
  ...Object.fromEntries(attrs.map(({ el, name, key }) => [key, el.getAttribute(name)])),
};

const DICTIONARIES = { ko: korean, en, ja, 'zh-Hans': zhHans, 'zh-Hant': zhHant };
let dictionary = korean;

/** 스크립트에서 쓰는 글. {이름} 자리에 값을 넣는다. */
export const t = (key, values = {}) => dictionary[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);

/** [v:vocal], [b:beat], [n:DAW]처럼 적은 낱말에 아카펠라(빨강), 비트(파랑), 브랜드 그라데이션(시안에서 마젠타)의 색을 입힌다(.ld-v, .ld-b, .ld-n). */
const colored = (text) => text.split(/(\[[vbn]:[^\]]+\])/).map((part) => {
  const match = /^\[([vbn]):([^\]]+)\]$/.exec(part);
  if (!match) return part;
  const word = document.createElement('b');
  word.className = `ld-${match[1]}`;
  word.textContent = match[2];
  return word;
});

const apply = (lang) => {
  document.documentElement.lang = lang;
  document.title = dictionary[`${META}.title`];
  description.content = dictionary[`${META}.description`];
  texts.forEach(({ el, key, korean: nodes }) => {
    el.replaceChildren(...(lang === 'ko' ? nodes.map((node) => node.cloneNode(true)) : colored(dictionary[key])));
  });
  attrs.forEach(({ el, name, key }) => el.setAttribute(name, dictionary[key]));
};

/** 언어를 고르는 단추와 목록을 잇는다. 언어가 바뀌면 onChange를 부른다. */
export const bindLanguage = ({ onChange = () => {} } = {}) => {
  const root = document.getElementById('lang');
  const button = document.getElementById('lang-btn');
  const menu = document.getElementById('lang-menu');
  const items = [...menu.querySelectorAll('[data-lang]')];

  const close = ({ focus = false } = {}) => {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
  };

  const open = () => {
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    items.find((item) => item.getAttribute('aria-checked') === 'true').focus();
  };

  const change = (lang) => {
    dictionary = DICTIONARIES[lang];
    apply(lang);
    items.forEach((item) => item.setAttribute('aria-checked', String(item.dataset.lang === lang)));
    document.getElementById('lang-now').textContent = items.find((item) => item.dataset.lang === lang).textContent;
    onChange();
  };

  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  document.addEventListener('pointerdown', (event) => { if (!root.contains(event.target)) close(); });
  root.addEventListener('focusout', (event) => { if (event.relatedTarget && !root.contains(event.relatedTarget)) close(); });

  menu.addEventListener('click', (event) => {
    const lang = event.target.closest('[data-lang]')?.dataset.lang;
    if (!lang) return;
    close({ focus: true });
    change(lang);
    try { localStorage.setItem(KEY, lang); } catch { /* 저장소를 못 쓰면 이번에만 바꾼다 */ }
  });

  menu.addEventListener('keydown', (event) => {
    const at = items.indexOf(document.activeElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 }[event.key];
    if (event.key === 'Escape') close({ focus: true });
    else if (to !== undefined) items[(to + items.length) % items.length].focus();
    else return;
    event.preventDefault();
  });

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* 저장소를 못 쓰면 한국어 */ }
  if (saved !== 'ko' && Object.hasOwn(DICTIONARIES, saved)) change(saved);
  document.documentElement.classList.remove('ld-wait');
};
