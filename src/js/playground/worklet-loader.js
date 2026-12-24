// AudioWorklet 처리기 파일을 오디오 장치마다 한 번씩만 불러온다. 디제잉 효과(dj-fx.js)와 트랙 플러그인(plugin-fx.js)이 함께 쓴다.

/** @param {string} url 처리기 파일의 주소 */
export const createWorkletLoader = (url) => {
  const loading = new WeakMap();   // 오디오 장치마다 처리기를 불러오는 약속(Promise<boolean>)
  const loaded = new WeakMap();    // 다 불러온 결과. 바로 알아야 할 때(내보내기) 쓴다.

  /** 이 오디오 장치에 처리기를 불러온다. 쓸 수 있으면 true, AudioWorklet이 없는 환경이면 false. 여러 번 불러도 한 번만 불러온다. */
  const load = (context) => {
    if (!loading.has(context)) {
      const promise = context.audioWorklet
        ? context.audioWorklet.addModule(url).then(() => true, () => false)
        : Promise.resolve(false);
      loading.set(context, promise.then((ok) => {
        loaded.set(context, ok);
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
