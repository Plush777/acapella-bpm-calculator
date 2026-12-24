// BPM 입력과 길이 비율 결과

import { closestReading, parseTime } from '../core/calc.js';
import { duration, fixed2, isNegligible, percent2, trimNumber } from '../core/format.js';
import { fitRatio } from '../core/selectors.js';
import { isValidBpm, scaledBpm } from '../core/state.js';
import { createCounter } from './count.js';
import { byId, setHidden, setPressed, setText, setValue } from './dom.js';

const BPM_NAMES = [['bi', '반주'], ['bv', '아카펠라']];

/** 비율, 계산식, 정확한 값을 합쳐 이보다 길면 결과 칸의 글자를 줄인다(calculator.css의 .long). */
const LONG_RESULT = 30;

const ratioCounter = createCounter(byId('ratio'), (value) => value.toFixed(2));

const bpmError = (fields) => {
  const wrong = BPM_NAMES.find(([id]) => !isValidBpm(parseFloat(fields[id])));
  return wrong
    ? `${wrong[1]} BPM은 20부터 400까지 입력할 수 있습니다. 지금 결과는 이전 값으로 계산했습니다.`
    : '';
};

/** 결론을 먼저, 이유를 다음 문장에 쓴다. */
const ratioSentences = ({ bi, bv }, ratio) => {
  const change = ratio * 100 - 100;
  if (isNegligible(change)) {
    return ['길이를 조절하지 않아도 됩니다.', `두 곡 모두 ${trimNumber(bi)} BPM입니다.`];
  }
  const amount = fixed2(Math.abs(change));
  const from = `아카펠라가 ${trimNumber(bv)} BPM에서 ${trimNumber(bi)} BPM으로`;
  return change > 0
    ? [`아카펠라 길이를 ${amount}% 늘려야 반주와 맞습니다.`, `${from} 느려집니다.`]
    : [`아카펠라 길이를 ${amount}% 줄여야 반주와 맞습니다.`, `${from} 빨라집니다.`];
};

const newLength = (text, ratio) => {
  const original = parseTime(text);
  return Number.isNaN(original) ? '길이를 입력해 주세요' : duration(original * ratio);
};

export const renderTempo = ({ fields, beatsPerBar, vocalBase, vocalScale }) => {
  const error = bpmError(fields);

  BPM_NAMES.forEach(([id]) => {
    setValue(id, fields[id]);
    byId(id).setAttribute('aria-invalid', String(!isValidBpm(parseFloat(fields[id]))));
  });
  setText('err', error);
  setHidden('err', !error);
  setValue('meter', String(beatsPerBar));
  setPressed('scale', vocalScale);
  byId('scale').querySelectorAll('button').forEach((button) => {
    const value = scaledBpm(vocalBase, Number(button.dataset.v));
    button.disabled = !isValidBpm(value);
    button.querySelector('small').textContent = isValidBpm(value) ? `${trimNumber(value)} BPM` : '범위 밖';
  });
};

/**
 * 입력한 BPM이 절반이나 2배로 잡힌 것 같을 때 알릴 말. 괜찮으면 빈 글이다.
 * 직접 넣은 BPM을 기준으로 절반, 그대로, 2배 가운데 가장 알맞은 것을 고르고, 지금 고른 것과 다를 때만 알린다.
 */
export const halfOrDoubleHint = ({ bpm, vocalBase, vocalScale }) => {
  const closest = closestReading(bpm.bi, vocalBase);
  if (closest.factor === vocalScale || !isValidBpm(closest.bpm)) return '';
  const choice = { 0.5: '절반', 1: '그대로', 2: '2배' }[closest.factor];
  return `아카펠라 BPM이 실제로는 ${trimNumber(closest.bpm)}일 수 있습니다. 맞다면 설정의 아카펠라 BPM에서 '${choice}'를 골라 주세요.`;
};

export const renderRatio = (state) => {
  const { bpm, fields } = state;
  const ratio = fitRatio(state);

  ratioCounter.countTo(ratio * 100);
  setText('ratio-sr', `${percent2(ratio)}%`);
  const [verdict, reason] = ratioSentences(bpm, ratio);
  setText('say', verdict);
  setText('say2', reason);
  const formula = `${trimNumber(bpm.bv)} ÷ ${trimNumber(bpm.bi)} × 100`;
  const exact = `${(ratio * 100).toFixed(4)}%`;
  setText('fx', formula);
  setText('exact', exact);
  byId('result').classList.toggle('long', percent2(ratio).length + formula.length + exact.length > LONG_RESULT);
  setText('speed', `${(1 / ratio).toFixed(4)}배`);
  setValue('olen', fields.olen);
  setText('nlen', newLength(fields.olen, ratio));
};
