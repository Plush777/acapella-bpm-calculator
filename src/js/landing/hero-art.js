// 소개 페이지 첫 화면 띠(.ld-top)의 바탕: 격자 빛 그림(hero-bg.webp)이 먼저 페이드인되고, 0.5초 늦게 오른쪽 물결이 페이드인된다.
// 물결은 브랜드의 파형 리본 그림을 SVG로 옮긴 것이다. 그림과 같은 1344 x 756 좌표에 리본의 중심선을 점으로 적어 두고,
// 장면마다 중심선을 조금씩 흔들고(sway) 리본을 비틀어(twist) 빛이 리본을 따라 흘러가게 다시 그린다. 가운데 가로 파형은 오른쪽으로 흐른다.
// 화면 밖에 있으면 그리지 않고, 움직임 줄이기를 켠 사람에게는 멈춘 한 장면만 보인다. 페이드인 모양은 landing.css의 '나타나는 움직임'에 있다.

const NS = 'http://www.w3.org/2000/svg';
const W = 1344;          // 그림 좌표의 폭. 높이는 756이다(viewBox).
const AXIS = 378;        // 가로 파형의 가운데 줄
const STEP = 8;          // 리본 중심선의 점 간격(px)
// 1초에 그리는 장면 수. 화면 주사율(60 이상)보다 낮춘다: 리본이 천천히 움직여 차이가 거의 없고,
// 아래 들어 보기 유리 카드가 장면마다 뒤를 다시 흐리게 하므로. 폰은 더 아낀다.
const FPS = matchMedia('(max-width: 760px)').matches ? 20 : 30;
const LIGHT = [-0.42, -0.58, 0.7];   // 왼쪽 위 앞에서 오는 빛(화면 x, 화면 y, 화면 밖으로)

// 브랜드 색: 시안에서 마젠타로, 사이에 라벤더
const CYAN = '#22d3ee';
const SKY = '#7dd3fc';
const LAVENDER = '#a5b4fc';
const VIOLET = '#c4b5fd';
const PINK = '#f0abfc';
const MAGENTA = '#e879f9';

/* ---------- 리본과 선 ---------- */

// 유리 리본과 은빛 금속 리본. pts는 중심선이 지나는 점이고, 대개 그림 밖에서 시작해 그림 밖으로 나간다.
// sway: [흔들림 px, 물결 길이 px, 빠르기 rad/s, 처음 위상], twist: [기본 기울기 rad, 비틀림 rad, 물결 길이 px, 빠르기 rad/s, 처음 위상]
// taper: 리본 앞과 끝에서 폭이 0에서 커지는 구간(전체 길이에 대한 비율). colors: 그림 x 위치마다 리본 색(리본이 대개 왼쪽에서 오른쪽으로 가므로).
const RIBBONS = [
  {   // 아래에서 흐릿하게 올라와 금속 리본 뒤로 사라지는 얇은 유리 리본(맨 뒤)
    kind: 'glass', width: 18, alpha: 0.6, taper: [0, 0.35],
    pts: [[760, 800], [818, 722], [890, 676], [965, 656], [1040, 628], [1090, 600]],
    sway: [6, 260, 0.9, 1.2], twist: [0.45, 0.45, 300, 0.7, 0.4],
    colors: [[760, VIOLET], [1090, PINK]],
  },
  {   // 왼쪽 아래에서 와서 가운데에서 솟구쳤다가 오른쪽 위로 나가는 넓은 유리 리본
    kind: 'glass', width: 46, alpha: 1,
    pts: [[505, 810], [580, 718], [650, 640], [722, 576], [795, 551], [862, 560], [922, 578], [962, 552],
      [992, 440], [1014, 300], [1038, 182], [1068, 132], [1108, 140], [1146, 190], [1190, 226],
      [1238, 202], [1278, 132], [1308, 44], [1326, -40]],
    sway: [9, 420, 0.75, 0], twist: [0.35, 0.6, 520, 0.6, 0],
    colors: [[540, SKY], [800, CYAN], [930, PINK], [1010, CYAN], [1120, VIOLET], [1200, PINK], [1290, SKY]],
  },
];

// 가운데 가로 파형의 유리 리본. 가운데(center)에서 가장 높고 양 끝으로 갈수록 낮아지는 사인파가 오른쪽으로 흐른다.
// 양 끝에서는 폭도 줄어 가운데 줄로 녹아든다. lean은 마루를 오른쪽으로 조금 기울여 입체로 보이게 한다.
// 사인파 자체가 흐르므로 테두리를 따라 흐르는 빛(glint)은 두지 않는다.
const STRANDS = [
  { glint: false, width: 13, alpha: 0.75, amp: 92, len: 162, speed: 0.9, phase: 1.1, center: 1050, spread: 210, lean: 0.22, twist: [0.25, 0.6, 240, 0.9, 1] },
  { glint: false, width: 17, alpha: 1, amp: 112, len: 150, speed: 1.05, phase: 0, center: 1030, spread: 200, lean: 0.28, twist: [0.3, 0.6, 220, 1.1, 0] },
];
const STRAND_COLORS = [[720, CYAN], [880, SKY], [1000, VIOLET], [1120, PINK], [1260, MAGENTA]];

// 넓은 유리 리본 앞을 지나는 은빛 금속 리본
const METAL = {
  kind: 'metal', width: 30, alpha: 1,
  pts: [[660, 812], [728, 722], [796, 657], [866, 614], [928, 624], [976, 642], [1020, 620], [1050, 540],
    [1072, 430], [1092, 346], [1120, 304], [1160, 268], [1205, 252], [1246, 268], [1278, 274], [1308, 222],
    [1332, 140], [1356, 40]],
  sway: [8, 460, 0.65, 2.2], twist: [0.2, 0.75, 420, 0.8, 2],
  colors: [[680, '#6f7888'], [900, '#a7afbd'], [1060, '#8e97a7'], [1220, '#b59fc4'], [1344, '#8f9bb0']],
};

// 리본 둘레를 지나는 가는 빛줄기
const GHOSTS = [
  { pts: [[1128, 190], [1168, 142], [1204, 96], [1232, 46], [1248, 0]], color: PINK, alpha: 0.65, sway: [5, 200, 1.1, 0.3] },
  { pts: [[1244, 306], [1284, 264], [1310, 214], [1332, 160], [1350, 110]], color: PINK, alpha: 0.5, sway: [4, 180, 1.3, 1.4] },
  { pts: [[1186, 636], [1116, 652], [1046, 684], [990, 716], [950, 756]], color: SKY, alpha: 0.35, sway: [4, 220, 0.9, 2.5] },
];

// 가는 반짝임 [x, y, 반지름, 위상]
const SPARKS = [[700, 548, 0.9, 0.2], [846, 536, 1, 1.1], [882, 561, 1.4, 2.3], [922, 543, 1, 0.7], [868, 618, 0.8, 3.1],
  [930, 170, 0.9, 1.7], [1182, 330, 1.3, 0.4], [1198, 318, 0.9, 2.8], [1208, 344, 1.1, 1.3], [1176, 452, 0.9, 2], [1262, 312, 0.8, 0.9]];

/* ---------- 모양 계산 ---------- */

const fixed = (v) => Math.round(v * 10) / 10;
const clamp = (v) => Math.min(1, Math.max(0, v));
const ease = (v) => v * v * (3 - 2 * v);

/** 색을 흰색 쪽으로 r만큼 옮긴다(테두리를 몸통보다 밝게). */
const tint = (hex, r) => `#${[1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16);
  return Math.round(c + (255 - c) * r).toString(16).padStart(2, '0');
}).join('')}`;

/** 점들을 지나는 매끈한 곡선(캐트멀롬)을 STEP px마다 고르게 놓인 점으로 바꾼다. */
const smooth = (pts) => {
  const dense = [];
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [p0, p1, p2, p3] = [pts[Math.max(i - 1, 0)], pts[i], pts[i + 1], pts[Math.min(i + 2, pts.length - 1)]];
    for (let j = 0; j < 24; j += 1) {
      const t = j / 24;
      const t2 = t * t;
      const t3 = t2 * t;
      dense.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
        + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  dense.push(pts.at(-1));
  const out = [dense[0]];
  let left = STEP;
  for (let i = 1; i < dense.length; i += 1) {
    let [ax, ay] = dense[i - 1];
    const [bx, by] = dense[i];
    let seg = Math.hypot(bx - ax, by - ay);
    while (seg >= left) {
      const r = left / seg;
      ax += (bx - ax) * r;
      ay += (by - ay) * r;
      out.push([ax, ay]);
      seg -= left;
      left = STEP;
    }
    left -= seg;
  }
  out.push(dense.at(-1));
  return out;
};

/** 점마다 진행 방향의 왼쪽을 가리키는 단위 벡터 */
const normals = (pts) => pts.map((_, i) => {
  const [ax, ay] = pts[Math.max(i - 1, 0)];
  const [bx, by] = pts[Math.min(i + 1, pts.length - 1)];
  const len = Math.hypot(bx - ax, by - ay) || 1;
  return [-(by - ay) / len, (bx - ax) / len];
});

/** 처음 모양에 흔들림을 더한 중심선. 흔들림은 중심선을 따라 흘러가는 사인파다. */
const swayed = ({ base, norms }, [amp, len, speed, phase], t) => base.map(([x, y], i) => {
  const d = amp * Math.sin((2 * Math.PI * i * STEP) / len - speed * t + phase);
  return [x + norms[i][0] * d, y + norms[i][1] * d];
});

/** 리본 앞과 끝에서 폭이 0에서 커지게 하는 배율 */
const tapered = (count, width, [head, tail] = [0, 0]) => Array.from({ length: count }, (_, i) => {
  const f = i / (count - 1);
  return width * (head ? ease(clamp(f / head)) : 1) * (tail ? ease(clamp((1 - f) / tail)) : 1);
});

/** 가로 파형의 중심선과 점마다의 폭 */
const strandAt = ({ amp, len, speed, phase, center, spread, lean, width }, t) => {
  const pts = [];
  const widths = [];
  for (let x = 680; x <= W + 20; x += 6) {
    const env = Math.exp(-(((x - center) / spread) ** 2));
    const y = AXIS - amp * env * Math.sin((2 * Math.PI * x) / len - speed * t + phase);
    pts.push([x + lean * (AXIS - y), y]);
    widths.push(width * (0.08 + 0.92 * Math.sqrt(env)));
  }
  return { pts, widths };
};

/**
 * 중심선에서 리본의 두 가장자리와 점마다의 밝기(0~1)를 구한다.
 * 리본을 중심선 둘레로 비틀면 화면에 보이는 폭은 cos만큼 줄고, 면이 빛을 향하는 만큼 밝다.
 * 비틀림은 늘 ±90도 안이라 두 가장자리가 서로 넘어가지 않고, 가장 얇을 때도 두께(3px)만큼은 보인다.
 */
const ribbonAt = (center, widths, [base, amp, len, speed, phase], t) => {
  const norms = normals(center);
  const a = [];
  const b = [];
  const lit = [];
  let s = 0;
  center.forEach(([x, y], i) => {
    if (i) s += Math.hypot(x - center[i - 1][0], y - center[i - 1][1]);
    const [nx, ny] = norms[i];
    const turn = base + amp * Math.sin((2 * Math.PI * s) / len - speed * t + phase);
    const half = Math.max((widths[i] / 2) * Math.cos(turn), Math.min(1.5, widths[i] / 2));
    a.push([x + nx * half, y + ny * half]);
    b.push([x - nx * half, y - ny * half]);
    // 면의 법선: 화면 안에서는 -n 쪽으로 sin만큼, 화면 밖으로 cos만큼. 뒷면도 보이므로 절댓값을 쓴다.
    const sin = Math.sin(turn);
    lit.push(Math.abs(-nx * sin * LIGHT[0] - ny * sin * LIGHT[1] + Math.cos(turn) * LIGHT[2]));
  });
  return { a, b, lit };
};

const pt = ([x, y]) => `${fixed(x)} ${fixed(y)}`;
const line = (pts) => `M${pts.map(pt).join('L')}`;
/** 두 가장자리 사이에서 f 비율 자리의 줄(0은 a 쪽, 1은 b 쪽)을 글자로 바꿔 둔 것 */
const between = (a, b, f) => a.map(([x, y], i) => pt([x + (b[i][0] - x) * f, y + (b[i][1] - y) * f]));

/** 글자로 바꿔 둔 두 줄 사이의 띠. from~to 점만. 점을 장면마다 한 번만 글자로 바꾸려고 글자 배열을 받는다. */
const band = (top, bottom, from = 0, to = top.length - 1) => {
  let d = `M${top[from]}`;
  for (let i = from + 1; i <= to; i += 1) d += `L${top[i]}`;
  for (let i = to; i >= from; i -= 1) d += `L${bottom[i]}`;
  return `${d}Z`;
};

/**
 * 리본을 따라 밝기를 덧칠할 경로들(단계마다 하나). 같은 단계가 이어지는 칸은 한 조각으로 묶는다.
 * 칸마다 따로 칠하면 칸 사이에 이음매가 보인다. 단계를 잘게 나눠 단계가 바뀌는 곳이 계단처럼 보이지 않게 한다.
 */
const shade = (top, bottom, lit, { count, level }) => {
  const parts = Array.from({ length: count }, () => '');
  const n = top.length - 1;
  let from = 0;
  let current = level((lit[0] + lit[1]) / 2);
  for (let i = 1; i <= n; i += 1) {
    const next = i < n ? level((lit[i] + lit[i + 1]) / 2) : -2;
    if (next === current) continue;
    if (current >= 0) parts[current] += band(top, bottom, from, i);
    from = i;
    current = next;
  }
  return parts;
};

/* ---------- SVG 요소 ---------- */

const el = (name, attrs = {}, parent = null) => {
  const node = document.createElementNS(NS, name);
  Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, value));
  parent?.append(node);
  return node;
};

let gradients = 0;
/** x를 따라 색이 바뀌는 그라데이션. 그림 좌표 그대로 칠한다. stops: [x, 색, 투명도] */
const gradient = (defs, stops, opacity = 1) => {
  gradients += 1;
  const id = `ld-wave-g${gradients}`;
  const g = el('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: W, y2: 0 }, defs);
  stops.forEach(([x, color, alpha = opacity]) => el('stop', { offset: (x / W).toFixed(4), 'stop-color': color, 'stop-opacity': alpha }, g));
  return `url(#${id})`;
};

/**
 * 밝기 덧칠 단계: colors는 단계마다 [색, 투명도], level은 면이 빛을 향한 정도(0~1)를 단계 번호로 바꾼다(-1은 칠하지 않음).
 * 유리는 빛을 향한 곳에만 흰빛을 조금, 금속은 빛을 등진 곳을 어둡게 하고 향한 곳을 세게 밝힌다.
 */
const toneOf = (count, curve, paint) => {
  const colors = Array.from({ length: count }, (_, k) => paint(k / (count - 1)));
  const level = (v) => {
    const k = Math.round(curve(v) * (count - 1));
    return colors[k][1] > 0.005 ? k : -1;
  };
  return { count, colors, level };
};
const GLASS = toneOf(12, (v) => clamp((v - 0.4) / 0.6) ** 2, (u) => ['#fff', 0.18 * u]);

/** 금속 면의 덧칠 색과 투명도. 빛을 등지면 어둡게, 향하면 세게 밝힌다. */
const metalPaint = (v) => {
  const u = clamp((v - 0.3) / 0.7) ** 1.6;
  return u < 0.42 ? ['#070a16', 0.6 * ((0.42 - u) / 0.42)] : ['#fff', 0.85 * ((u - 0.42) / 0.58) ** 1.3];
};
const CHUNK = 10;   // 금속 밝기를 칠하는 토막의 칸 수

/**
 * 금속 리본의 밝기. 금속은 밝기가 크게 바뀌어 단계로 칠하면 칸마다 각져 보이므로, 리본을 짧은 토막으로 나눠
 * 토막마다 리본 방향의 그라데이션으로 칠한다. 토막 안에서는 리본이 거의 곧아서 밝기가 매끄럽게 이어진다.
 */
const makeGloss = (g, defs, paint) => {
  let chunks = null;
  return (center, top, bottom, lit) => {
    const last = center.length - 1;
    if (!chunks) {
      chunks = [];
      for (let from = 0; from < last; from += CHUNK) {
        const to = Math.min(from + CHUNK, last);
        gradients += 1;
        const grad = el('linearGradient', { id: `ld-wave-g${gradients}`, gradientUnits: 'userSpaceOnUse' }, defs);
        const stops = [];
        for (let i = from; i < to; i += 2) stops.push([i, el('stop', {}, grad)]);
        stops.push([to, el('stop', {}, grad)]);
        chunks.push({ from, to, grad, stops, path: el('path', { fill: `url(#ld-wave-g${gradients})` }, g) });
      }
    }
    chunks.forEach(({ from, to, grad, stops, path }) => {
      const [x1, y1] = center[from];
      const [x2, y2] = center[to];
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len2 = dx * dx + dy * dy || 1;
      grad.setAttribute('x1', fixed(x1));
      grad.setAttribute('y1', fixed(y1));
      grad.setAttribute('x2', fixed(x2));
      grad.setAttribute('y2', fixed(y2));
      let before = 0;
      stops.forEach(([i, stop]) => {
        const [x, y] = center[i];
        before = Math.max(before, clamp(((x - x1) * dx + (y - y1) * dy) / len2));
        const [color, alpha] = paint(lit[i]);
        stop.setAttribute('offset', before.toFixed(3));
        stop.setAttribute('stop-color', color);
        stop.setAttribute('stop-opacity', alpha.toFixed(3));
      });
      path.setAttribute('d', band(top, bottom, from, to));
    });
  };
};

/** 유리나 금속 리본 하나를 그릴 요소들을 만든다. 돌려주는 함수에 장면마다 중심선과 폭을 넘겨 모양을 고친다. */
const makeRibbon = (layer, defs, { kind, alpha, colors, twist, glint: flowing = true }) => {
  const glass = kind === 'glass';
  const g = el('g', { opacity: alpha }, layer);
  const body = el('path', { fill: gradient(defs, colors, glass ? 0.2 : 1) }, g);
  // 길이 방향의 밝기: 유리는 단계로 나눈 흰빛, 금속은 토막마다 그라데이션
  const sheen = glass ? GLASS.colors.map(([color, o]) => el('path', { fill: color, 'fill-opacity': fixed(o * 1000) / 1000 }, g)) : null;
  const gloss = glass ? null : makeGloss(g, defs, metalPaint);
  const rim = gradient(defs, colors.map(([x, c]) => [x, glass ? tint(c, 0.35) : '#f8fafc']));
  const round = { fill: 'none', 'stroke-linejoin': 'round', 'stroke-linecap': 'round' };

  // 폭 방향의 결: 유리는 빛을 받는 쪽 안에 비친 네온빛과 가는 빛줄, 금속은 빛을 받는 쪽의 밝은 띠와 반대쪽 그늘
  const parts = glass
    ? {
      neon: el('path', { fill: rim, 'fill-opacity': 0.16 }, g),
      inner: el('path', { ...round, stroke: '#fff', 'stroke-width': 0.8, 'stroke-opacity': 0.32 }, g),
    }
    : {
      shine: el('path', { fill: '#fff', 'fill-opacity': 0.16 }, g),
      shadow: el('path', { fill: '#070a16', 'fill-opacity': 0.3 }, g),
    };
  // 테두리: 위쪽(a)이 빛을 받아 밝다. 유리는 위쪽 테두리가 네온처럼 번지고, 금속은 번지지 않는다.
  const glowA = glass ? el('path', { ...round, stroke: rim, 'stroke-width': 7, 'stroke-opacity': 0.2 }, g) : null;
  const edgeA = el('path', { ...round, stroke: rim, 'stroke-width': glass ? 1.6 : 1.3, 'stroke-opacity': 0.95 }, g);
  const edgeB = el('path', { ...round, stroke: glass ? rim : '#3f4757', 'stroke-width': 1.1, 'stroke-opacity': glass ? 0.6 : 0.9 }, g);
  // 위쪽 테두리를 따라 흘러가는 빛. 길이를 1000으로 놓고 짧은 선 하나만 보이게 한다.
  const glint = flowing ? el('path', { ...round, stroke: '#fff', 'stroke-width': 2, 'stroke-opacity': 0.8, pathLength: 1000, 'stroke-dasharray': '60 940' }, g) : null;

  const glintSpeed = glass ? 90 : 75;   // 길이 1000 중 1초에 지나가는 만큼
  const glintStart = glass ? 0 : 500;   // 두 리본의 빛이 같은 자리에서 나란히 흐르지 않게

  return (center, widths, t) => {
    const { a, b, lit } = ribbonAt(center, widths, twist, t);
    const top = a.map(pt);
    const bottom = b.map(pt);
    body.setAttribute('d', band(top, bottom));
    if (glass) {
      shade(top, bottom, lit, GLASS).forEach((d, i) => sheen[i].setAttribute('d', d));
      parts.neon.setAttribute('d', band(top, between(a, b, 0.3)));
      parts.inner.setAttribute('d', `M${between(a, b, 0.24).join('L')}`);
    } else {
      gloss(center, top, bottom, lit);
      parts.shine.setAttribute('d', band(between(a, b, 0.1), between(a, b, 0.34)));
      parts.shadow.setAttribute('d', band(between(a, b, 0.72), bottom));
    }
    const edge = `M${top.join('L')}`;
    const edge2 = `M${bottom.join('L')}`;
    glowA?.setAttribute('d', edge);
    edgeA.setAttribute('d', edge);
    edgeB.setAttribute('d', edge2);
    if (!glint) return;
    glint.setAttribute('d', edge);
    glint.setAttribute('stroke-dashoffset', fixed(1000 - ((glintStart + t * glintSpeed) % 1000)));
  };
};

/** 가는 빛줄기 하나(번짐 + 선). glow가 false면 번짐 없이 선만 긋는다. 여러 토막이면 점 배열의 배열을 받는다. */
const makeThread = (layer, { color, alpha, width = 1, glow = true }) => {
  const round = { fill: 'none', stroke: color, 'stroke-linecap': 'round' };
  const halo = glow ? el('path', { ...round, 'stroke-width': width * 5, 'stroke-opacity': alpha * 0.18 }, layer) : null;
  const thin = el('path', { ...round, 'stroke-width': width, 'stroke-opacity': alpha }, layer);
  return (pts) => {
    const d = Array.isArray(pts[0][0]) ? pts.map(line).join('') : line(pts);
    halo?.setAttribute('d', d);
    thin.setAttribute('d', d);
  };
};

/** 움직이지 않는 곁들임: 가운데 가로줄, 작은 파형 표시, 눈금 */
const drawStill = (layer, defs) => {
  const axis = gradient(defs, [[700, CYAN, 0], [800, CYAN, 0.9], [1000, LAVENDER, 0.55], [1240, MAGENTA, 0.9], [W, MAGENTA, 0.2]]);
  [[14, 0.07], [4, 0.3], [1.2, 1]].forEach(([w, o]) => el('path', { d: `M700 ${AXIS}H${W}`, stroke: axis, 'stroke-width': w, 'stroke-opacity': o, fill: 'none' }, layer));

  // 오른쪽 아래의 작은 파형 표시: 한 번 크게 울리고 잦아든다.
  const blip = [];
  for (let x = 1086; x <= 1196; x += 2) blip.push([x, 546 - 40 * Math.exp(-(x - 1090) / 26) * Math.sin((x - 1090) / 7.5)]);
  el('path', { d: 'M1060 546H1232M1192 518V590', stroke: LAVENDER, 'stroke-width': 0.7, 'stroke-opacity': 0.35, fill: 'none' }, layer);
  el('path', { d: line(blip), stroke: PINK, 'stroke-width': 1, 'stroke-opacity': 0.75, fill: 'none' }, layer);

  // 가운데 위의 짧은 세로 눈금
  const ticks = [10, 18, 26, 14, 22, 8].map((h, i) => `M${940 + i * 3} ${262 - h}V262`).join('');
  el('path', { d: ticks, stroke: '#dbeafe', 'stroke-width': 0.8, 'stroke-opacity': 0.45, fill: 'none' }, layer);
};

/* ---------- 시작 ---------- */

/** 물결 SVG를 채우고, 시각(초)을 받아 그 장면을 그리는 함수를 돌려준다. */
const buildWave = (svg) => {
  const defs = el('defs', {}, svg);
  const back = el('g', {}, svg);
  drawStill(back, defs);

  // 가운데 가로줄에서 갈라져 나오는 가는 파형 다발. 왼쪽은 시안, 오른쪽은 마젠타
  const hairColor = gradient(defs, [[760, CYAN], [1000, LAVENDER], [1240, MAGENTA]]);
  // 다발은 가운데 줄의 왼쪽과 오른쪽 끝에서만 출렁이고 그 사이는 가운데 줄과 겹치므로, 두 토막만 그린다.
  const hairs = Array.from({ length: 8 }, (_, i) => makeThread(back, { color: hairColor, alpha: 0.6 - i * 0.04, width: 0.7, glow: false }));
  const hairAt = (from, to, i, t) => {
    const pts = [];
    for (let x = from; x <= to; x += 4) {
      const env = Math.exp(-(((x - 832) / 36) ** 2)) + 0.85 * Math.exp(-(((x - 1288) / 38) ** 2));
      pts.push([x, AXIS - (20 + i * 7) * env * Math.sin((2 * Math.PI * x) / 46 - 1.6 * t + i * 0.32)]);
    }
    return pts;
  };
  const ghosts = GHOSTS.map((spec) => {
    const base = smooth(spec.pts);
    return { spec, base, norms: normals(base), draw: makeThread(back, spec) };
  });

  // 겹치는 차례(뒤에서 앞으로): 얇은 유리 리본, 뒤쪽 가로 파형, 넓은 유리 리본, 앞쪽 가로 파형, 금속 리본
  const [thinLayer, backLayer, wideLayer, frontLayer, metalLayer] = Array.from({ length: 5 }, () => el('g', {}, svg));
  const along = (spec, layer) => {
    const base = smooth(spec.pts);
    return { spec, base, norms: normals(base), widths: tapered(base.length, spec.width, spec.taper), draw: makeRibbon(layer, defs, spec) };
  };
  const ribbons = [along(RIBBONS[0], thinLayer), along(RIBBONS[1], wideLayer), along(METAL, metalLayer)];
  const strands = STRANDS.map((spec, i) => ({ spec, draw: makeRibbon(i ? frontLayer : backLayer, defs, { kind: 'glass', colors: STRAND_COLORS, ...spec }) }));

  const sparks = SPARKS.map(([cx, cy, r, phase]) => ({ phase, dot: el('circle', { cx, cy, r, fill: '#e0f7ff' }, svg) }));

  return (t) => {
    hairs.forEach((draw, i) => draw([hairAt(724, 940, i, t), hairAt(1172, W + 8, i, t)]));
    ghosts.forEach((g) => g.draw(swayed(g, g.spec.sway, t)));
    ribbons.forEach((r) => r.draw(swayed(r, r.spec.sway, t), r.widths, t));
    strands.forEach(({ spec, draw }) => {
      const { pts, widths } = strandAt(spec, t);
      draw(pts, widths, t);
    });
    sparks.forEach(({ phase, dot }) => dot.setAttribute('opacity', fixed(0.35 + 0.65 * Math.max(0, Math.sin(t * 1.3 + phase * 2.1)))));
  };
};

export const startHeroArt = () => {
  const art = document.querySelector('.ld-top-art');
  if (!art) return;
  const img = art.querySelector('.ld-top-bg');
  const svg = art.querySelector('.ld-top-wave');

  // 그림이 다 와서 풀린 다음에 페이드인을 시작한다. 늦게 오면 반쯤 그려진 그림이 나타나므로.
  // 그림이 오지 않아도 4초 뒤에는 보인다(바탕과 물결이 숨은 채로 남지 않게).
  let shown = false;
  const show = () => {
    if (shown) return;
    shown = true;
    art.classList.add('ld-art-in');
  };
  const loaded = img.complete ? Promise.resolve() : new Promise((resolve) => {
    img.addEventListener('load', resolve, { once: true });
    img.addEventListener('error', resolve, { once: true });
  });
  loaded.then(() => img.decode?.()).catch(() => {}).then(show);
  setTimeout(show, 4000);

  const draw = buildWave(svg);
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const start = performance.now();
  let visible = true;
  let raf = 0;
  let last = -Infinity;

  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (now - last < 1000 / FPS - 4) return;   // 주사율이 조금 흔들려도 장면을 건너뛰지 않게 4ms 여유를 둔다.
    last = now;
    draw((now - start) / 1000);
  };
  const update = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    if (visible && !still.matches) raf = requestAnimationFrame(tick);
  };

  draw(0);   // 첫 화면을 그리기 전에 한 장면을 그려 둔다. 움직임 줄이기에서는 이 장면에 멈춰 있다.
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    update();
  }).observe(art);
  still.addEventListener('change', update);
};
