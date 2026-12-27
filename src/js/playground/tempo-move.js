// 템포나 박자를 고쳤을 때 클립, 오토메이션 그래프, 반복 구간을 마디에 맞춰 옮긴다. 템포 계산은 tempo-map.js.
//
// 클립과 그래프는 초로 저장하므로, 앞 구간의 템포를 고치면 뒤 구간의 마디 선만 밀리고 클립은 제자리에 남는다.
// 그래서 구간마다 첫 마디가 밀린 만큼 그 구간에서 시작하는 것을 통째로 옮긴다.
//   - 템포를 고친 구간 안에서는 옮기지 않는다. 클립 소리의 빠르기는 템포를 따르지 않으므로, 마디를 따라 옮기면 이어 놓은 클립 사이가 벌어진다.
//   - 구간째로 같은 만큼 옮기므로 구간 안의 간격도 그대로다. 구간이 하나면 아무것도 옮기지 않는다.

import { AUTO_PARAMS, dbAt, mergePoints, pointAt, SAME_TIME, segmentAt } from './envelope.js';
import { normalizeTempoChanges, sectionAt, tempoSections, timeOfBar } from './tempo-map.js';

/**
 * 그래프 점을 구간마다 옮긴다. shifts[i]는 구간 i를 옮길 만큼(초)이다.
 * 구간과 구간 사이가 벌어지거나 좁아지는 자리에서 선이 기울어 있었으면, 두 구간의 모양이 그대로 남게 양쪽에 점을 둔다.
 */
const movePoints = (points, scale, sections, shifts) => {
  const keep = [];
  const cuts = sections.map(({ end }, i) => {
    if (i === sections.length - 1) return Infinity;
    const gap = shifts[i + 1] - shifts[i];
    if (!gap) return end;
    const cut = Math.min(end, end + gap - SAME_TIME * 2);   // 앞 구간이 짧아졌으면 넘치는 점은 버린다.
    const a = segmentAt(points, end);
    const flat = (a < 0 || points[a].db === points[a + 1].db) && dbAt(points, cut, scale) === dbAt(points, end, scale);
    if (!flat) {
      const { shape, ...left } = pointAt(points, cut, scale);
      keep.push({ ...left, t: cut + shifts[i] }, { ...pointAt(points, end, scale), t: end + shifts[i + 1] });
    }
    return cut;
  });
  const moved = points.flatMap((p) => {
    const i = sections.findLastIndex(({ start }) => start <= p.t + SAME_TIME);
    return p.t < cuts[i] ? [{ ...p, t: p.t + shifts[i] }] : [];
  });
  return mergePoints([keep, moved]);
};

/**
 * 템포(bpm, tempoChanges)나 박자(beatsPerBar)를 changes로 바꾼 프로젝트와, 함께 옮긴 클립 수를 돌려준다.
 * 박자가 바뀌면 템포가 바뀌는 마디도 새 박자에서 가장 가까운 마디로 옮긴다(4/4의 7마디는 3/4의 9마디).
 * @returns {{ project: object, moved: number, shift: (time: number) => number }} shift는 예전 자리(초)를 새 자리로 바꾼다.
 */
export const retime = (project, changes) => {
  const next = { ...project, ...changes };
  const barOf = (bar) => (next.beatsPerBar === project.beatsPerBar || !bar ? bar
    : Math.max(1, Math.round((bar * project.beatsPerBar) / next.beatsPerBar)));
  next.tempoChanges = normalizeTempoChanges((next.tempoChanges ?? []).map((change) => ({ ...change, bar: barOf(change.bar) })));

  const sections = tempoSections(project);
  const shifts = sections.map(({ bar, start }) => {
    const by = timeOfBar(next, barOf(bar)) - start;
    return Math.abs(by) < 1e-9 ? 0 : by;
  });
  const shift = (time) => Math.max(0, time + shifts[sectionAt(project, time).index]);
  if (shifts.every((by) => !by)) return { project: next, moved: 0, shift };

  let moved = 0;
  next.clips = project.clips.map((clip) => {
    const start = shift(clip.start);
    if (start === clip.start) return clip;
    moved += 1;
    return { ...clip, start };
  });
  next.tracks = project.tracks.map((track) => {
    const graphs = AUTO_PARAMS.filter(({ key }) => track.automation[key]?.length)
      .map(({ key, scale }) => [key, movePoints(track.automation[key], scale, sections, shifts)]);
    return graphs.length ? { ...track, automation: { ...track.automation, ...Object.fromEntries(graphs) } } : track;
  });
  const loop = { ...project.loop, start: shift(project.loop.start), end: shift(project.loop.end) };
  if (loop.end > loop.start) next.loop = loop;
  return { project: next, moved, shift };
};

/** 두 프로젝트의 템포와, 템포를 따라 옮기는 것(클립, 그래프, 반복 구간)이 모두 같은지. 페이더나 메트로놈 같은 것은 달라도 된다. */
const sameLayout = (a, b) => a.bpm === b.bpm && a.beatsPerBar === b.beatsPerBar && a.tempoChanges === b.tempoChanges && a.clips === b.clips
  && a.loop.start === b.loop.start && a.loop.end === b.loop.end
  && a.tracks.length === b.tracks.length && a.tracks.every((track, i) => track.automation === b.tracks[i].automation);

const barsOf = (changes) => (changes ?? []).map(({ bar }) => bar).join();

/**
 * 잇달아 고칠 때 쓰는 retime을 만든다. 템포만, 또는 박자만 이어서 고치는 동안에는 늘 고치기 시작한 때의 자리에서 다시 셈한다.
 * 고친 결과에서 이어 셈하면 값을 되돌려 넣어도 클립이 제자리로 돌아오지 않는다. 앞 구간을 빠르게 고치면 그 구간 끝에 있던 클립이
 * 다음 구간의 자리에 남는데, 다시 느리게 고칠 때 다음 구간의 클립들과 함께 뒤로 밀리기 때문이다.
 * 돌려주는 함수는 (프로젝트, 바꿀 값, 재생선)을 받아 { project, moved: 옮긴 클립 수, playhead: 옮긴 재생선 }을 돌려준다.
 */
export const createRetimer = () => {
  let last = null;   // 바로 앞에서 고친 것 { kind, from: 고치기 시작한 때의 프로젝트, to: 고친 결과, head: 그 두 때의 재생선 }

  return (project, changes, playhead) => {
    const goal = { ...project, ...changes };
    const meter = goal.beatsPerBar !== project.beatsPerBar;
    const tempo = goal.bpm !== project.bpm || goal.tempoChanges !== project.tempoChanges;
    const kind = meter && tempo ? null : (meter && 'meter') || 'tempo';
    // 템포가 바뀌는 마디를 더하거나 지웠으면 구간이 달라졌으므로 새로 시작한다.
    const goOn = kind !== null && last?.kind === kind && sameLayout(project, last.to)
      && (meter || barsOf(goal.tempoChanges) === barsOf(last.from.tempoChanges));
    const from = goOn ? last.from : project;
    // 박자만 고칠 때 템포가 바뀌는 마디는 처음 것에서 다시 옮긴다.
    const times = { bpm: goal.bpm, beatsPerBar: goal.beatsPerBar, tempoChanges: meter && goOn ? from.tempoChanges : goal.tempoChanges };
    const { project: placed, shift } = retime(from, times);
    const next = {
      ...goal,
      tempoChanges: placed.tempoChanges,
      clips: placed.clips,
      loop: { ...project.loop, start: placed.loop.start, end: placed.loop.end },
      tracks: project.tracks.map((track, i) => {
        const { automation } = placed.tracks[i];
        return automation === track.automation ? track : { ...track, automation };
      }),
    };
    const stayed = goOn && last.head.to === playhead;   // 그사이 재생선을 옮기지 않았다
    const head = stayed ? shift(last.head.from) : (goOn ? retime(project, changes).shift : shift)(playhead);
    last = { kind, from, to: next, head: { from: stayed ? last.head.from : playhead, to: goOn && !stayed ? null : head } };
    return { project: next, moved: next.clips.filter((clip, i) => clip.start !== project.clips[i].start).length, playhead: head };
  };
};
