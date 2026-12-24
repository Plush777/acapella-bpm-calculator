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
