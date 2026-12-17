// 소개 페이지와 다운로드 페이지의 언어 바꾸기. 처음은 늘 한국어이고, 고른 언어는 이 브라우저에 기억한다.
// 한국어 글은 각 페이지의 HTML에 있다. 처음 한 번 그대로 모아 두었다가 한국어로 돌아올 때 쓴다.

import ko from './i18n/ko.js';

const KEY = 'wavmix-lang';
const META = document.body.dataset.meta ?? 'meta';   // 탭 제목과 설명의 번역 이름. 페이지마다 다르다.
const LOAD = {
  en: () => import('./i18n/en.js'),
  ja: () => import('./i18n/ja.js'),
  'zh-Hans': () => import('./i18n/zh-hans.js'),
  'zh-Hant': () => import('./i18n/zh-hant.js'),
};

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

let dictionary = korean;

/** 스크립트에서 쓰는 글. {이름} 자리에 값을 넣는다. */
export const t = (key, values = {}) => dictionary[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);

/** [v:vocal], [b:beat]처럼 적은 낱말에 아카펠라와 비트의 색을 입힌다. */
const colored = (text) => text.split(/(\[[vb]:[^\]]+\])/).map((part) => {
  const match = /^\[([vb]):([^\]]+)\]$/.exec(part);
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

  let turn = 0;   // 빠르게 여러 번 고르면 마지막에 고른 언어만 쓴다.
  const change = async (lang) => {
    turn += 1;
    const mine = turn;
    const next = lang === 'ko' ? korean : (await LOAD[lang]()).default;
    if (mine !== turn) return;
    dictionary = next;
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
    // 글을 받지 못하면(인터넷이 끊긴 때) 지금 언어를 그대로 둔다.
    change(lang).then(() => localStorage.setItem(KEY, lang)).catch(() => {});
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
  if (!LOAD[saved]) return;
  change(saved).catch(() => {}).finally(() => document.documentElement.classList.remove('ld-wait'));
};
