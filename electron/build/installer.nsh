; Windows 설치 파일에 더하는 것. electron-builder가 이 이름(build/installer.nsh)의 파일을 스스로 찾아 넣는다.

; 앱을 지울 때, 앱에 저장한 프로젝트와 받은 샘플도 함께 지울지 묻는다.
; 말없이 지우면 작업한 것이 사라지고, 말없이 남기면 다 지운 줄 안다. 그래서 처음 고른 답은 '아니요'(남기기)다.
; 새 버전을 덮어 설치하면서 옛 버전을 지울 때(isUpdated)와 묻지 않고 지울 때(/S)는 남긴다.
!macro customUnInstall
  ${ifNot} ${isUpdated}
  ${andIfNot} ${Silent}
    MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "앱에 저장한 프로젝트와 받은 샘플도 함께 지울까요?$\r$\n$\r$\n지우면 되돌릴 수 없습니다. '아니요'를 누르면 이 컴퓨터에 남고, 앱을 다시 설치하면 그대로 나옵니다." IDNO keepAppData
    ; 자료는 늘 사용자별 폴더에 있다. 모든 사용자용으로 설치했으면 잠깐 사용자 쪽으로 바꿔서 지운다.
    ${if} $installMode == "all"
      SetShellVarContext current
    ${endif}
    ; Electron은 제품 이름으로 된 폴더를 쓴다. 이름에 쓸 수 없는 글자가 있으면 다른 이름이 되므로 electron-builder가 아는 이름을 모두 본다.
    RMDir /r "$APPDATA\${APP_FILENAME}"
    !ifdef APP_PRODUCT_FILENAME
      RMDir /r "$APPDATA\${APP_PRODUCT_FILENAME}"
    !endif
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endif}
    keepAppData:
  ${endif}
!macroend
