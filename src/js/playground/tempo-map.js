// 프로젝트의 템포와 마디. 한 프로젝트 안에서 마디마다 템포를 다르게 할 수 있다(bpm이 다른 두 곡을 이어 붙이는 리믹스).
//
//   project.bpm           처음(1마디)부터의 템포
//   project.tempoChanges  그 뒤에 템포가 바뀌는 곳 [{ bar: 마디(0부터, 1 이상), bpm }]. 마디 순서로 두고, 없으면 처음 템포 하나다.
//
// 템포가 같은 데까지를 '구간'이라고 부른다. 템포는 마디 첫 박에서만 한 번에 바뀌고, 서서히 바뀌지는 않는다.
// 템포는 마디 눈금, 스냅, 메트로놈, 효과의 박자를 정할 뿐이고 클립 소리의 빠르기는 바꾸지 않는다.
// 클립과 그래프는 초로 저장하므로, 템포를 고쳐 뒤 구간의 자리가 밀릴 때 함께 옮기는 일은 tempo-move.js가 한다.

export const MIN_BPM = 20;
export const MAX_BPM = 400;

const EDGE = 1e-6;   // 구간의 첫 박에서 이만큼(초) 앞이면 그 구간으로 본다. 소수 계산에서 생기는 아주 작은 차이를 넘긴다.

/** 읽은 값을 쓸 수 있는 것만 남겨 마디 순서로 둔다. 같은 마디가 둘이면 뒤의 것을 쓴다. */
export const normalizeTempoChanges = (changes) => {
  const bars = new Map();
  (Array.isArray(changes) ? changes : []).forEach((change) => {
    const { bar, bpm } = change ?? {};
    if (Number.isInteger(bar) && bar > 0 && Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM) bars.set(bar, { bar, bpm });
  });
  return [...bars.values()].sort((a, b) => a.bar - b.bar);
};

// 매 화면마다 여러 번 묻으므로 프로젝트마다 한 번만 계산한다. 프로젝트는 고칠 때마다 새 객체가 된다.
const known = new WeakMap();

/**
 * 템포가 같은 구간들. 늘 하나 이상이다.
 * { index, bar: 시작 마디(0부터), bpm, beat: 한 박(초), beats: 구간 앞의 박 수, start, end: 시작과 끝(초, 마지막은 Infinity) }
 */
export const tempoSections = (project) => {
  const saved = known.get(project);
  if (saved) return saved;
  const { bpm, beatsPerBar, tempoChanges = [] } = project;
  const list = [{ bar: 0, bpm }, ...tempoChanges];
  let start = 0;
  const sections = list.map((change, index) => {
    const beat = 60 / change.bpm;
    const next = list[index + 1];
    const end = next ? start + (next.bar - change.bar) * beatsPerBar * beat : Infinity;
    const section = { index, bar: change.bar, bpm: change.bpm, beat, beats: change.bar * beatsPerBar, start, end };
    start = end;
    return section;
  });
  known.set(project, sections);
  return sections;
};

/** time(초)이 든 구간 */
export const sectionAt = (project, time) => tempoSections(project).findLast((s) => s.start <= time + EDGE) ?? tempoSections(project)[0];

/** 그 자리의 템포(BPM) */
export const bpmAt = (project, time) => sectionAt(project, time).bpm;

/** 처음부터 센 beat번째 박(0부터)의 시간(초) */
export const timeOfBeat = (project, beat) => {
  const section = tempoSections(project).findLast((s) => s.beats <= beat);
  return section.start + (beat - section.beats) * section.beat;
};

/** 마디(0부터)의 첫 박의 시간(초) */
export const timeOfBar = (project, bar) => timeOfBeat(project, bar * project.beatsPerBar);

/** time이나 그 뒤에 처음 오는 박(0부터) */
export const nextBeat = (project, time) => {
  const { start, beat, beats } = sectionAt(project, time);
  return beats + Math.ceil((time - start) / beat - EDGE);
};

/** 가장 가까운 박의 시간 */
export const nearestBeatTime = (project, time) => {
  const { start, end, beat } = sectionAt(project, time);
  return Math.min(end, start + Math.round((time - start) / beat) * beat);
};

/** 가장 가까운 마디(0부터) */
export const nearestBar = (project, time) => {
  const { start, beat, bar } = sectionAt(project, time);
  return Math.max(0, bar + Math.round((time - start) / beat / project.beatsPerBar));
};

/**
 * 재생 구간(pass: 오디오 시각 at에 프로젝트 위치 from부터 to까지)에서 템포가 정해지는 순간들. 소리 엔진이 효과의 박자를 맞출 때 쓴다.
 * [{ at: 오디오 시각, bpm, from }]. from은 처음부터 이 템포였다면 그 박에 있을 시간(초)이다.
 * 휩쓸기 효과는 from x 템포로 몇 번째 박인지 셈하므로, 이렇게 주면 앞 구간의 템포가 달라도 마디 눈금에 맞고 바뀌는 자리에서도 끊기지 않는다.
 */
export const tempoEvents = (project, { at, from, to }) => tempoSections(project)
  .filter(({ start, end }) => end > from + EDGE && start < to)
  .map(({ start, beat, beats, bpm }) => {
    const begin = Math.max(from, start);
    return { at: at + begin - from, bpm, from: beats * beat + begin - start };
  });

/** bar(0부터)부터의 템포를 bpm으로. 프로젝트에 덮어쓸 값을 돌려준다. 0이면 처음 템포를 바꾼다. */
export const withTempo = (project, bar, bpm) => (bar > 0
  ? { tempoChanges: normalizeTempoChanges([...(project.tempoChanges ?? []), { bar, bpm }]) }
  : { bpm });

/** bar의 템포 바꾸기를 지운다. 그 구간은 앞 구간의 템포를 이어받는다. */
export const withoutTempo = (project, bar) => ({ tempoChanges: (project.tempoChanges ?? []).filter((change) => change.bar !== bar) });
