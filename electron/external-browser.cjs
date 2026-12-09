// 샘플 사이트를 컴퓨터에 설치된 진짜 브라우저(Chrome, 없으면 Edge)의 앱 모드 창으로 연다.
// 패널 안(webview)에서는 SampleFocus의 Cloudflare 보안 확인이 앱 안 접속을 거절하므로, 그때 쓰는 길이다.
// 창은 탭과 주소창이 없고, 연 뒤에 플레이그라운드 패널 자리로 옮겨 붙인다(Windows).
// 평소 브라우저 프로필로 열기 때문에 그 브라우저의 로그인과 다운로드 폴더를 그대로 쓴다.

const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { screen, shell } = require('electron');

/** Windows에서 브라우저 실행 파일을 찾는다. 사용자별 설치, 전체 설치 순서로 본다. */
const findBrowser = () => {
  if (process.platform !== 'win32') return null;
  const roots = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)']].filter(Boolean);
  const candidates = [
    { name: 'Chrome', exe: 'chrome', rel: ['Google', 'Chrome', 'Application', 'chrome.exe'] },
    { name: 'Edge', exe: 'msedge', rel: ['Microsoft', 'Edge', 'Application', 'msedge.exe'] },
  ];
  for (const browser of candidates) {
    for (const root of roots) {
      const file = path.join(root, ...browser.rel);
      if (fs.existsSync(file)) return { ...browser, file };
    }
  }
  return null;
};

// 새로 생긴 브라우저 창을 찾아 정해 준 자리로 옮기고, 플레이그라운드 창을 주인(owner)으로 삼는다.
// 주인을 정해 두면 플레이그라운드를 눌러도 브라우저 창이 그 뒤로 숨지 않고, 플레이그라운드를 닫으면 함께 닫힌다.
// 좌표는 물리 픽셀이므로 이 스크립트도 DPI를 아는 프로세스로 돌린다.
const PLACE_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class PgWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] public static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  public static List<long> Windows(string exe) {
    var pids = new HashSet<uint>();
    foreach (var p in Process.GetProcessesByName(exe)) pids.Add((uint)p.Id);
    var list = new List<long>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pids.Contains(pid) && IsWindowVisible(h)) {
        var sb = new StringBuilder(64); GetClassName(h, sb, 64);
        if (sb.ToString() == "Chrome_WidgetWin_1") list.Add(h.ToInt64());
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
'@
[PgWin]::SetProcessDPIAware() | Out-Null
$before = [PgWin]::Windows($env:PG_EXE)
Start-Process -FilePath $env:PG_FILE -ArgumentList $env:PG_ARGS
'started'
for ($i = 0; $i -lt 60; $i++) {
  Start-Sleep -Milliseconds 100
  $fresh = [PgWin]::Windows($env:PG_EXE) | Where-Object { $before -notcontains $_ } | Select-Object -First 1
  if ($fresh) {
    $h = [IntPtr]::new($fresh)
    [PgWin]::SetWindowLongPtr($h, -8, [IntPtr]::new([long]$env:PG_OWNER)) | Out-Null
    [PgWin]::SetWindowPos($h, [IntPtr]::Zero, [int]$env:PG_X, [int]$env:PG_Y, [int]$env:PG_W, [int]$env:PG_H, 0x0040) | Out-Null
    'placed'
    exit 0
  }
}
'opened'
`;

/**
 * url을 브라우저 앱 모드 창으로 열고 bounds(플레이그라운드 창 안의 CSS 픽셀 사각형) 자리에 붙인다.
 * @returns {Promise<{ browser: string | null, placed: boolean }>}
 */
const openInBrowser = async (win, url, bounds) => {
  const browser = findBrowser();
  if (!browser) {
    // Mac이나 브라우저를 찾지 못한 경우: 기본 브라우저의 새 탭으로 연다.
    await shell.openExternal(url);
    return { browser: null, placed: false };
  }

  // 화면 좌표(DIP)로 바꾼 뒤 물리 픽셀로 바꾼다. 패널이 너무 좁으면 쓸 만한 크기로 넓힌다.
  const content = win.getContentBounds();
  const zoom = win.webContents.getZoomFactor();
  const dip = {
    x: Math.round(content.x + bounds.x * zoom),
    y: Math.round(content.y + bounds.y * zoom),
    width: Math.max(420, Math.round(bounds.width * zoom)),
    height: Math.max(480, Math.round(bounds.height * zoom)),
  };
  const px = screen.dipToScreenRect(win, dip);
  const owner = win.getNativeWindowHandle();
  const ownerId = owner.length >= 8 ? owner.readBigUInt64LE(0) : BigInt(owner.readUInt32LE(0));

  const args = [`--app=${url}`, '--new-window', `--window-position=${px.x},${px.y}`, `--window-size=${px.width},${px.height}`]
    .map((arg) => `"${arg}"`).join(' ');

  const result = await new Promise((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', PLACE_SCRIPT], {
      windowsHide: true,
      timeout: 20000,
      env: {
        ...process.env,
        PG_FILE: browser.file,
        PG_EXE: browser.exe,
        PG_ARGS: args,
        PG_OWNER: String(ownerId),
        PG_X: String(px.x),
        PG_Y: String(px.y),
        PG_W: String(px.width),
        PG_H: String(px.height),
      },
    }, (_error, stdout) => resolve(String(stdout || '').trim()));
  });

  if (!result.includes('started')) {
    // 창 옮기기 스크립트가 브라우저를 열기 전에 멈췄으면(PowerShell을 쓸 수 없는 경우 등) 자리는 못 맞추고 브라우저만 연다.
    spawn(browser.file, [`--app=${url}`, '--new-window'], { detached: true, stdio: 'ignore' }).unref();
    return { browser: browser.name, placed: false };
  }
  return { browser: browser.name, placed: result.endsWith('placed') };
};

module.exports = { findBrowser, openInBrowser };
