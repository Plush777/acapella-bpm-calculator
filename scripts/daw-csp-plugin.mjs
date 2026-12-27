// DAW 페이지(playground.html)에 '여기 적힌 곳의 스크립트만 실행한다'는 규칙(Content-Security-Policy)을 적어 넣는 Vite 플러그인. vite.config.js가 쓴다.
// DAW는 다른 사람이 만든 프로젝트 파일도 연다. 파일에 숨겨 둔 코드가 화면까지 들어가더라도 브라우저가 실행하지 않는다.
// 그 앞에서 막는 것이 둘 더 있다: 파일을 열 때 값을 다듬는 project-check.js, 화면에 글자로만 넣는 escape.
//
// 페이지 앞머리의 짧은 스크립트들은 파일이 아니라 페이지 안에 있어서, 그 글의 지문(sha256)을 규칙에 적어 알아보게 한다. 글을 고치면 지문도 따라 바뀐다.
// 다른 사이트의 스크립트를 새로 불러오려면 OUTSIDE에 그 주소를 더한다. 빠뜨리면 실행되지 않고, 개발자 도구 콘솔에 Content Security Policy 오류가 남는다.

import { createHash } from 'node:crypto';
import { basename } from 'node:path';

const PAGE = 'playground.html';
const OUTSIDE = [   // 클라우드(Firebase)가 불러오는 Google 스크립트
  'https://apis.google.com',   // 로그인 창
  // App Check. google.com/recaptcha/ 폴더를 다 열면 그 안의 소개 페이지(about)가 쓰는 AngularJS까지 불러올 수 있어, 화면에 끼어든 글이 코드로 실행된다.
  'https://www.google.com/recaptcha/enterprise.js', 'https://www.gstatic.com/recaptcha/',
];

const CHARSET = '<meta charset="utf-8">';
const INLINE = /<script>([\s\S]*?)<\/script>/g;

/** 브라우저는 줄 끝(CRLF)을 LF로 바꿔 읽은 글로 지문을 잰다. */
const hashOf = (code) => `'sha256-${createHash('sha256').update(code.replaceAll('\r\n', '\n')).digest('base64')}'`;

const policyFor = (html) => [
  // wasm-unsafe-eval은 MP3 변환기(wasm)를 위한 것이다. 변환은 워커가 하므로 Chrome에서는 없어도 되지만, 페이지의 규칙을 워커에도 거는 브라우저에서 막히지 않게 둔다.
  // 글을 코드로 바꿔 실행하는 것(eval)은 이것이 있어도 막힌다.
  ['script-src', "'self'", "'wasm-unsafe-eval'", ...[...html.matchAll(INLINE)].map(([, code]) => hashOf(code)), ...OUTSIDE],
  ['object-src', "'none'"],
  ['base-uri', "'none'"],
].map((rule) => rule.join(' ')).join('; ');

export const dawCsp = () => ({
  name: 'daw-csp',
  transformIndexHtml: {
    order: 'post',   // Vite가 페이지를 다 고친 다음에 지문을 잰다.
    handler: (html, { filename }) => {
      if (basename(filename) !== PAGE) return html;
      if (!html.includes(CHARSET)) throw new Error(`${PAGE}에 ${CHARSET}가 없어 스크립트 규칙을 넣을 수 없습니다.`);
      return html.replace(CHARSET, `${CHARSET}\n  <meta http-equiv="Content-Security-Policy" content="${policyFor(html)}">`);
    },
  },
});
