// 화면이 마이크, 위치, 알림 같은 권한을 물을 때 무엇을 허락할지 정한다.
// Electron은 따로 정해 두지 않으면 사용자에게 묻지 않고 모두 허락한다. 그래서 쓰는 것만 적어 두고 나머지는 모두 거절한다.

/** 플레이그라운드 화면이 쓰는 것: 계산 결과 복사하기, 샘플을 받는 폴더 연결하기(다음에 켤 때 다시 묻지 않고 이어 쓴다) */
const APP_PERMISSIONS = new Set(['clipboard-sanitized-write', 'fileSystem']);

/**
 * 샘플 사이트에 허락하는 것. 보통 브라우저도 묻지 않고 되는 것들이다.
 * 전체 화면, 링크 복사하기, 사이트 안에 끼운 로그인 화면이 제 쿠키를 쓰는 것, 끊겼던 요청을 다시 보내는 것(Splice가 쓴다)
 */
const SITE_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write', 'storage-access', 'top-level-storage-access', 'background-sync']);

/**
 * 세션 하나에서 허락할 것을 정한다. 이 세션으로 여는 창과 그 안의 창에 모두 듣는다.
 * @param {import('electron').Session} target
 * @param {(permission: string, details: object) => boolean} allows
 */
const limitPermissions = (target, allows) => {
  target.setPermissionRequestHandler((_contents, permission, answer, details) => answer(allows(permission, details)));
  // 묻기 전에 이미 허락되어 있는지 볼 때(navigator.permissions, 장치 목록의 이름 등)의 답
  target.setPermissionCheckHandler((_contents, permission, _origin, details) => allows(permission, details));
};

module.exports = { APP_PERMISSIONS, SITE_PERMISSIONS, limitPermissions };
