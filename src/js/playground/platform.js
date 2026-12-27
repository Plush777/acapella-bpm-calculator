// 웹인지 앱인지 가린다.

// Android, iOS 앱은 Capacitor가 알려 주고, 데스크톱 앱은 app:// 주소로 연다(electron/serve.cjs).
// 사용자 에이전트의 'Electron'으로는 가리지 않는다. Electron으로 만든 다른 브라우저도 있어서다.
export const isApp = () => Boolean(window.Capacitor?.isNativePlatform?.()) || !/^https?:$/.test(window.location.protocol);

/** 배포한 웹사이트 주소. 앱에는 플레이그라운드만 있어서, 다른 페이지는 이 주소를 브라우저로 연다. */
export const SITE = 'https://acapella-bpm-calculator.onrender.com/';

/** 앱 설치 파일을 올려 두는 곳의 가장 새 버전. PC 앱의 '새 버전 확인'이 브라우저로 연다. */
export const LATEST_RELEASE = 'https://github.com/Plush777/acapella-bpm-calculator/releases/latest';
