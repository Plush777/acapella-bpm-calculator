// 샘플 사이트를 컴퓨터에 설치된 진짜 브라우저(Chrome, 없으면 Edge)의 앱 모드 창으로 열고, 플레이그라운드 패널 자리에 붙여 둔다.
// 패널 안(webview)에서는 SampleFocus의 Cloudflare 보안 확인이 앱 안 접속을 거절하므로, 그때 쓰는 길이다.
// 평소 브라우저 프로필로 열기 때문에 그 브라우저의 로그인과 다운로드 폴더를 그대로 쓴다.
//
// 붙여 둔 창은 앱 창이 움직이거나 크기가 바뀌거나 패널이 바뀔 때마다 다시 옮긴다(Windows).
// 창을 옮기는 일은 계속 떠 있는 PowerShell 도우미 하나가 맡는다. 명령마다 새로 띄우면 느려서 끄는 동안 따라오지 못한다.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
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

// 도우미: 한 줄에 JSON 명령 하나를 받고, 한 줄에 JSON 답 하나를 낸다.
//   launch  새 브라우저 창을 열고 찾아서 플레이그라운드 창을 주인(owner)으로 삼는다. 주인이 있으면 앱을 눌러도 뒤로 숨지 않고,
//           앱을 최소화하면 함께 숨는다.
//   place   창을 사각형 자리로 옮기고 보인다. Windows 창의 보이지 않는 테두리만큼 넓혀서 눈에 보이는 가장자리를 맞춘다.
//   hide    창을 숨긴다(패널을 닫거나 다른 사이트를 볼 때).
//   alive   창이 아직 있는지(사용자가 닫았는지) 본다.
//   close   창을 닫는다(앱을 닫을 때).
// 좌표는 물리 픽셀이므로 도우미도 DPI를 아는 프로세스로 돌린다.
const HELPER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.Encoding]::UTF8
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
public static class PgWin {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out RECT r, int size);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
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
  // 눈에 보이는 가장자리가 x, y, w, h에 오도록 옮긴다. 창 사각형(GetWindowRect)에는 보이지 않는 테두리가 들어 있다.
  public static void Place(IntPtr h, int x, int y, int w, int hh) {
    RECT outer, visible;
    int l = 0, t = 0, r = 0, b = 0;
    if (GetWindowRect(h, out outer) && DwmGetWindowAttribute(h, 9, out visible, Marshal.SizeOf(typeof(RECT))) == 0) {
      l = visible.L - outer.L; t = visible.T - outer.T; r = outer.R - visible.R; b = outer.B - visible.B;
    }
    ShowWindow(h, 9);
    SetWindowPos(h, IntPtr.Zero, x - l, y - t, w + l + r, hh + t + b, 0x0040 | 0x0010);
  }
}
'@
[PgWin]::SetProcessDPIAware() | Out-Null
function Reply($obj) { [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
Reply @{ ready = $true }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $c = $line | ConvertFrom-Json
    $h = if ($c.hwnd) { [IntPtr]::new([long]$c.hwnd) } else { [IntPtr]::Zero }
    switch ($c.cmd) {
      'launch' {
        $before = [PgWin]::Windows($c.exe)
        Start-Process -FilePath $c.file -ArgumentList $c.args
        $found = $null
        for ($i = 0; $i -lt 80 -and -not $found; $i++) {
          Start-Sleep -Milliseconds 100
          $found = [PgWin]::Windows($c.exe) | Where-Object { $before -notcontains $_ } | Select-Object -First 1
        }
        if ($found) {
          $w = [IntPtr]::new([long]$found)
          [PgWin]::SetWindowLongPtr($w, -8, [IntPtr]::new([long]$c.owner)) | Out-Null
          [PgWin]::Place($w, $c.x, $c.y, $c.w, $c.h)
          Reply @{ hwnd = [string]$found }
        } else { Reply @{ hwnd = $null } }
      }
      'place' { if ([PgWin]::IsWindow($h)) { [PgWin]::Place($h, $c.x, $c.y, $c.w, $c.h) }; Reply @{ ok = $true } }
      'hide' { if ([PgWin]::IsWindow($h)) { [PgWin]::ShowWindow($h, 0) | Out-Null }; Reply @{ ok = $true } }
      'alive' { Reply @{ alive = [PgWin]::IsWindow($h) } }
      'close' { if ([PgWin]::IsWindow($h)) { [PgWin]::PostMessage($h, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null }; Reply @{ ok = $true } }
      default { Reply @{ error = 'unknown' } }
    }
  } catch { Reply @{ error = $_.Exception.Message } }
}
`;

/** 계속 떠 있는 창 옮기기 도우미. 명령을 차례로 보내고 답을 한 줄씩 받는다. */
const createHelper = () => {
  let child = null;
  let buffer = '';
  const waiting = [];   // 답을 기다리는 명령의 resolve. 도우미는 명령 순서대로 답한다.

  const start = () => {
    // 스크립트는 파일로 넘긴다. 표준 입력은 명령을 받는 데 써야 해서다. 파일에는 BOM을 붙여 Windows PowerShell이 UTF-8로 읽게 한다.
    const file = path.join(os.tmpdir(), 'acapella-playground-dock.ps1');
    fs.writeFileSync(file, `\ufeff${HELPER_SCRIPT}`, 'utf8');
    child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', file], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    // 맨 처음 답(ready)은 스크립트를 다 읽고 준비됐다는 뜻이다.
    waiting.push(() => {});
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        if (!line.startsWith('{')) continue;
        let reply = {};
        try { reply = JSON.parse(line); } catch { /* 깨진 줄은 빈 답으로 본다 */ }
        waiting.shift()?.(reply);
      }
    });
    child.on('exit', () => {
      child = null;
      while (waiting.length) waiting.shift()({ error: 'exit' });
    });
  };

  const send = (command) => new Promise((resolve) => {
    if (!child) start();
    waiting.push(resolve);
    child.stdin.write(`${JSON.stringify(command)}\n`, 'utf8');
  });

  const stop = () => {
    if (child) child.kill();
  };

  return { send, stop };
};

/**
 * 플레이그라운드 창(win) 하나에 붙는 도킹 관리자.
 * - open(url, rect): 브라우저 앱 모드 창을 열어 rect 자리에 붙인다.
 * - update({ visible, rect }): 화면이 알려 주는 패널 자리. 보이지 않으면 창을 숨긴다.
 * 앱 창이 움직이거나 크기가 바뀌면 마지막 rect로 다시 옮긴다.
 */
const createDock = (win, { onClosed }) => {
  const helper = process.platform === 'win32' ? createHelper() : null;
  let hwnd = null;
  let rect = null;        // 플레이그라운드 창 안의 CSS 픽셀 사각형
  let visible = true;
  let busy = false;       // 옮기는 명령이 도우미에 가 있는 동안 다음 것은 미뤄 두고, 끝나면 가장 최근 것만 보낸다.
  let again = false;
  let aliveTimer = 0;

  /** CSS 픽셀 사각형을 화면의 물리 픽셀 사각형으로 바꾼다. */
  const toScreen = (r) => {
    const content = win.getContentBounds();
    const zoom = win.webContents.getZoomFactor();
    const dip = {
      x: Math.round(content.x + r.x * zoom),
      y: Math.round(content.y + r.y * zoom),
      width: Math.max(200, Math.round(r.width * zoom)),
      height: Math.max(200, Math.round(r.height * zoom)),
    };
    return screen.dipToScreenRect(win, dip);
  };

  const sync = async () => {
    if (!helper || !hwnd || !rect || win.isDestroyed()) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    if (visible && !win.isMinimized()) {
      const px = toScreen(rect);
      await helper.send({ cmd: 'place', hwnd, x: px.x, y: px.y, w: px.width, h: px.height });
    } else if (!visible) {
      await helper.send({ cmd: 'hide', hwnd });
    }
    busy = false;
    if (again) {
      again = false;
      sync();
    }
  };

  const forget = () => {
    hwnd = null;
    clearInterval(aliveTimer);
  };

  // 앱 창이 바뀔 때마다 다시 맞춘다. 최소화하면 주인을 따라 저절로 숨고, 복원하면 여기서 다시 보인다.
  for (const name of ['move', 'resize', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) {
    win.on(name, sync);
  }
  // 'close'가 아니라 'closed'에서 닫는다. 저장하지 않은 프로젝트를 물을 때 사용자가 취소하면 창이 남기 때문이다.
  win.on('closed', () => {
    if (hwnd) helper?.send({ cmd: 'close', hwnd });
    forget();
    // 닫기 명령이 도우미에 닿을 틈을 준 뒤 도우미를 끝낸다.
    setTimeout(() => helper?.stop(), 500);
  });

  const open = async (browser, url, r) => {
    rect = r;
    visible = true;
    if (!helper) return { placed: false };
    // 이미 붙여 둔 창이 있으면 새로 열지 않고 그 창을 보인다.
    if (hwnd && (await helper.send({ cmd: 'alive', hwnd })).alive) {
      await sync();
      return { placed: true };
    }
    const px = toScreen(r);
    const owner = win.getNativeWindowHandle();
    const ownerId = owner.length >= 8 ? owner.readBigUInt64LE(0) : BigInt(owner.readUInt32LE(0));
    const args = [`--app=${url}`, '--new-window', `--window-position=${px.x},${px.y}`, `--window-size=${px.width},${px.height}`]
      .map((arg) => `"${arg}"`).join(' ');
    const reply = await helper.send({
      cmd: 'launch', file: browser.file, exe: browser.exe, args, owner: String(ownerId), x: px.x, y: px.y, w: px.width, h: px.height,
    });
    if (reply.error === 'exit') {
      // 도우미를 띄우지 못했다(PowerShell을 쓸 수 없는 경우 등). 자리는 못 맞추고 브라우저만 연다.
      spawn(browser.file, [`--app=${url}`, '--new-window'], { detached: true, stdio: 'ignore' }).unref();
      return { placed: false };
    }
    if (!reply.hwnd) return { placed: false };
    hwnd = reply.hwnd;
    // 사용자가 브라우저 창을 닫으면 더는 따라다니지 않는다.
    clearInterval(aliveTimer);
    aliveTimer = setInterval(async () => {
      if (!hwnd || busy) return;
      const { alive } = await helper.send({ cmd: 'alive', hwnd });
      if (alive === false) {
        forget();
        onClosed();
      }
    }, 2000);
    return { placed: true };
  };

  const update = ({ visible: show, rect: r }) => {
    if (r) rect = r;
    visible = Boolean(show);
    sync();
  };

  return { open, update, isDocked: () => Boolean(hwnd) };
};

/**
 * url을 브라우저 앱 모드 창으로 열고 rect(플레이그라운드 창 안의 CSS 픽셀 사각형) 자리에 붙인다.
 * @returns {Promise<{ browser: string | null, placed: boolean }>}
 */
const openInBrowser = async (dock, url, rect) => {
  const browser = findBrowser();
  if (!browser) {
    // Mac이나 브라우저를 찾지 못한 경우: 기본 브라우저의 새 탭으로 연다.
    await shell.openExternal(url);
    return { browser: null, placed: false };
  }
  const { placed } = await dock.open(browser, url, rect);
  return { browser: browser.name, placed };
};

module.exports = { findBrowser, openInBrowser, createDock };
