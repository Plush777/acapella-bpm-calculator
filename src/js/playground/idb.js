// 이 브라우저(IndexedDB)에 값을 넣고 꺼내는 작은 도우미. DJ 패드 소리(dj.js)와 플레이 모드의 곡 목록(dj-songs.js)이 쓴다.
// 쓸 때마다 열고 닫는다. 붙잡고 있으면 다른 탭에서 저장 칸을 늘릴 때 막힌다.

/**
 * @param {string} name 데이터베이스 이름
 * @param {string[]} stores 저장 칸 이름들. 없으면 처음 열 때 만든다.
 * @returns {(stores: string | string[], mode: 'readonly' | 'readwrite', run: (...stores: IDBObjectStore[]) => IDBRequest | void) => Promise<any>}
 *   run이 돌려준 요청의 결과로 끝난다.
 */
export const createDb = (name, stores) => {
  const open = () => new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => stores.forEach((store) => request.result.createObjectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

  return async (use, mode, run) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const names = [use].flat();
        const tx = db.transaction(names, mode);
        const request = run(...names.map((store) => tx.objectStore(store)));
        tx.oncomplete = () => resolve(request?.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);   // 저장 공간이 모자라면 여기로 온다
      });
    } finally {
      db.close();
    }
  };
};
