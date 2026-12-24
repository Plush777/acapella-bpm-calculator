// 소개 페이지의 시작점: 좁은 화면의 메뉴, 아래 구역의 색을 따르는 헤더, 맞춰 보기, 언어 바꾸기, 구역이 나타나는 움직임, 첫 화면 띠의 바탕(격자 빛 그림과 물결 그림), 첫 화면의 사용 영상, 폰 틀의 한국 시각

import './menu.js';
import { watchHeader } from './header.js';
import { createDemo } from './demo.js';
import { bindLanguage } from './lang.js';
import { startReveal, openEndOnce } from './reveal.js';
import { startHeroArt } from './hero-art.js';
import { startVideos } from './videos.js';
import { startPhoneClock } from './phone-clock.js';

watchHeader();
const demo = createDemo();
bindLanguage({ onChange: demo.render });
startReveal();   // 고른 언어로 글을 바꾼 다음에 시작한다.
openEndOnce();
startHeroArt();
startVideos();
startPhoneClock();
