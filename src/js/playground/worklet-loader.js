// AudioWorklet 처리기 파일을 오디오 장치마다 한 번씩만 불러온다. 디제잉 효과(dj-fx.js)와 트랙 플러그인(plugin-fx.js)이 함께 쓴다.

const WAITS = [0, 500, 1500];   // 받기 전에 쉬는 시간(ms). 받지 못하면 조금 쉬었다가 다시 해 보고, 세 번 안 되면 그만둔다.

/** @param {string} url 처리기 파일의 주소 */
export const createWorkletLoader = (url) => {
  const loading = new WeakMap();   // 오디오 장치마다 처리기를 불러오는 약속(Promise<boolean>)
  const loaded = new WeakMap();    // 다 불러온 결과. 바로 알아야 할 때(내보내기) 쓴다.
  let misses = 0;                  // 받지 못한 횟수

  /** 한 번 받아 본다. 브라우저는 한 번 실패한 주소를 같은 장치에서 다시 받지 않으므로, 그 뒤로는 주소 끝에 번호를 붙여 새로 받게 한다. */
  const fetchInto = (context) => context.audioWorklet.addModule(misses ? `${url}?again=${misses}` : url).then(() => true, () => {
    misses += 1;
    return false;
  });

  const tryAll = async (context) => {
    for (const ms of context.audioWorklet ? WAITS : []) {
      // eslint-disable-next-line no-await-in-loop
      if (ms) await new Promise((resolve) => { setTimeout(resolve, ms); });
      // eslint-disable-next-line no-await-in-loop
      if (await fetchInto(context)) return true;
    }
    return false;
  };

  /**
   * 이 오디오 장치에 처리기를 불러온다. 쓸 수 있으면 true, AudioWorklet이 없는 환경이거나 파일을 받지 못했으면 false.
   * 여러 번 불러도 한 번만 불러온다. 받지 못한 것은 기억하지 않아, 다음에 부르면(믹스를 다시 열면) 새로 받는다.
   */
  const load = (context) => {
    if (!loading.has(context)) {
      loading.set(context, tryAll(context).then((ok) => {
        loaded.set(context, ok);
        if (!ok) loading.delete(context);
        return ok;
      }));
    }
    return loading.get(context);
  };

  /** 처리기를 이미 다 불러와 바로 쓸 수 있는지 */
  const ready = (context) => loaded.get(context) === true;

  /** 다 불러온 결과(true, false)를 fn에 넘긴다. 이미 불러왔으면 바로 부르고, 아니면 다 불러온 뒤에 부른다. */
  const whenLoaded = (context, fn) => {
    if (loaded.has(context)) fn(loaded.get(context));
    else load(context).then(fn);
  };

  return { load, ready, whenLoaded };
};
