// 샘플 사이트를 컴퓨터에 설치된 진짜 브라우저(Chrome, 없으면 Edge)의 앱 모드 창으로 열고, 플레이그라운드 패널 안에 끼워 넣는다.
// 패널 안(webview)에서는 SampleFocus의 Cloudflare 보안 확인이 앱 안 접속을 거절하므로, 그때 쓰는 길이다.
// 평소 브라우저 프로필로 열기 때문에 그 브라우저의 로그인과 다운로드 폴더를 그대로 쓴다.
//
// 브라우저 창은 플레이그라운드 창의 자식 창으로 넣고(Windows), 브라우저가 그리는 제목 줄과 가장자리를 잘라 내
// 사이트 화면만 패널 자리에 보이게 한다. 자식 창이라 앱 창과 함께 움직이고 최소화되며, 따로 떠 보이는 그림자나 테두리가 없다.
// 창을 다루는 일은 계속 떠 있는 PowerShell 도우미 하나가 맡는다. 명령마다 새로 띄우면 느려서 패널을 따라오지 못한다.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { app, screen, shell } = require('electron');

/** Windows에서 브라우저 실행 파일을 찾는다. 사용자별 설치, 전체 설치 순서로 본다. */
const findBrowser = () => {
  if (process.platform !== 'win32') return null;
  const roots = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)']].filter(Boolean);
  const candidates = [
    { name: 'Chrome', exe: 'chrome', rel: ['Google', 'Chrome', 'Application', 'chrome.exe'], data: ['Google', 'Chrome', 'User Data'] },
    { name: 'Edge', exe: 'msedge', rel: ['Microsoft', 'Edge', 'Application', 'msedge.exe'], data: ['Microsoft', 'Edge', 'User Data'] },
  ];
  for (const browser of candidates) {
    for (const root of roots) {
      const file = path.join(root, ...browser.rel);
      if (fs.existsSync(file)) return { ...browser, file, dataDir: path.join(process.env.LOCALAPPDATA || '', ...browser.data) };
    }
  }
  return null;
};

/**
 * 브라우저가 파일을 받는 폴더. 마지막으로 쓴 프로필의 설정(Preferences)에서 읽고, 정해 두지 않았으면 Windows의 다운로드 폴더다.
 * 받을 때마다 위치를 묻게 해 두었으면 사용자가 고른 곳에 저장되므로 여기서는 알 수 없다.
 */
const downloadDirOf = (browser) => {
  try {
    const state = JSON.parse(fs.readFileSync(path.join(browser.dataDir, 'Local State'), 'utf8'));
    const profile = state?.profile?.last_used || 'Default';
    const prefs = JSON.parse(fs.readFileSync(path.join(browser.dataDir, profile, 'Preferences'), 'utf8'));
    const dir = prefs?.download?.default_directory;
    if (dir && fs.existsSync(dir)) return dir;
  } catch {
    // 설정을 읽지 못하면 기본 다운로드 폴더로 본다.
  }
  return app.getPath('downloads');
};

// 도우미: 한 줄에 JSON 명령 하나를 받고, 한 줄에 JSON 답 하나를 낸다. 좌표는 모두 플레이그라운드 창 안쪽의 물리 픽셀이다.
//   launch  새 브라우저 창을 열고 찾아서 플레이그라운드 창(owner)의 자식 창으로 넣은 뒤 자리를 잡는다.
//   place   자식 창으로 넣고(빠져 있으면 다시) 사이트 화면이 사각형 자리에 오게 옮긴 뒤, 제목 줄과 가장자리를 잘라 내 보인다.
//   hide    창을 숨긴다(패널을 닫거나 다른 사이트를 볼 때).
//   detach  자식 창에서 빼내 숨긴다(앱 창이 닫히기 직전. 앱 창과 함께 부서지지 않게).
//   focus   키보드 입력이 브라우저 창으로 가게 한다. 자식 창은 Windows가 활성 창(플레이그라운드)으로 키를 보내므로 직접 넘긴다.
//           브라우저에 딸린 작은 창(다운로드 말풍선 등)도 닫는다. 페이지 안을 누른 것이므로 바깥을 누른 것과 같다.
//   unfocus 키보드 초점을 플레이그라운드 창으로 되돌린다(앱 화면을 누를 때). 딸린 작은 창도 닫는다.
//   command 브라우저에 뒤로, 새로고침 같은 명령을 보낸다(WM_APPCOMMAND. 마우스의 뒤로 단추와 같은 길).
//   alive   창이 아직 있는지 본다.
//   close   창을 닫는다(앱을 닫은 뒤).
const HELPER_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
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
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr w, EnumProc p, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern IntPtr GetParent(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SetParent(IntPtr c, IntPtr p);
  [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")] static extern IntPtr GetWindowLongPtr(IntPtr h, int i);
  [DllImport("user32.dll", EntryPoint = "SetWindowLongPtrW")] static extern IntPtr SetWindowLongPtr(IntPtr h, int i, IntPtr v);
  [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern int SetWindowRgn(IntPtr h, IntPtr r, bool redraw);
  [DllImport("gdi32.dll")] static extern IntPtr CreateRectRgn(int a, int b, int c, int d);
  [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern IntPtr SetFocus(IntPtr h);
  [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cmd);
  // 브라우저 창에 딸린 작은 창(다운로드 말풍선, 메뉴, 고르기 목록)을 닫는다. 보통 Chrome은 바깥을 누르면 닫지만,
  // 자식 창으로 넣은 뒤에는 바깥 누름(활성 바뀜)을 알지 못해 계속 떠 있다.
  // 자식 창의 작은 창은 Windows가 맨 위 창(플레이그라운드, owner)을 주인으로 삼으므로, owner가 주인이면서
  // 브라우저 프로세스의 창인 것만 닫는다. 플레이그라운드 자신의 창(로그인 창 등)은 프로세스가 달라 건드리지 않는다.
  public static int Dismiss(IntPtr h, IntPtr owner) {
    uint browserPid; GetWindowThreadProcessId(h, out browserPid);
    var popups = new List<IntPtr>();
    EnumWindows((w, l) => {
      uint pid; GetWindowThreadProcessId(w, out pid);
      if (pid == browserPid && IsWindowVisible(w) && GetWindow(w, 4) == owner) popups.Add(w);   // GW_OWNER
      return true;
    }, IntPtr.Zero);
    foreach (var w in popups) PostMessage(w, 0x0010, IntPtr.Zero, IntPtr.Zero);   // WM_CLOSE
    return popups.Count;
  }
  // 브라우저 창에 키보드 초점을 준다. 다른 프로세스의 창이라 그 입력 줄에 잠깐 붙어서 SetFocus하고,
  // 브라우저가 자기 창이 활성이라고 여기게 WM_ACTIVATE를 보낸다(그래야 웹 화면이 키를 받는다).
  public static void Focus(IntPtr h) {
    uint pid; uint target = GetWindowThreadProcessId(h, out pid);
    uint me = GetCurrentThreadId();
    AttachThreadInput(me, target, true);
    SendMessage(h, 0x0086, new IntPtr(1), IntPtr.Zero);   // WM_NCACTIVATE
    SendMessage(h, 0x0006, new IntPtr(1), IntPtr.Zero);   // WM_ACTIVATE(WA_ACTIVE)
    SetFocus(h);
    AttachThreadInput(me, target, false);
  }
  // 키보드 초점을 브라우저 창에서 플레이그라운드 창으로 되돌린다. 브라우저에는 비활성이 됐다고 알린다.
  public static void Unfocus(IntPtr h, IntPtr owner) {
    uint pid; uint target = GetWindowThreadProcessId(owner, out pid);
    uint me = GetCurrentThreadId();
    SendMessage(h, 0x0006, IntPtr.Zero, IntPtr.Zero);       // WM_ACTIVATE(WA_INACTIVE)
    SendMessage(h, 0x0086, IntPtr.Zero, IntPtr.Zero);       // WM_NCACTIVATE(FALSE)
    AttachThreadInput(me, target, true);
    SetFocus(owner);
    AttachThreadInput(me, target, false);
  }
  public static void DpiAware() {
    // 모니터마다 배율을 따로 아는 방식(Per Monitor v2). 지원하지 않는 Windows에서는 예전 방식으로.
    try { if (SetThreadDpiAwarenessContext(new IntPtr(-4)) != IntPtr.Zero) return; } catch { }
    SetProcessDPIAware();
  }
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
  static IntPtr Content(IntPtr w) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(w, (h, l) => {
      var sb = new StringBuilder(64); GetClassName(h, sb, 64);
      if (sb.ToString() == "Chrome_RenderWidgetHostHWND") { found = h; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  // 브라우저 창을 owner의 자식 창으로 만든다. 떠 있는 창의 틀(WS_POPUP, WS_CAPTION, WS_THICKFRAME)을 빼고 WS_CHILD를 넣는다.
  static void Adopt(IntPtr h, IntPtr owner) {
    if (GetParent(h) == owner) return;
    long style = GetWindowLongPtr(h, -16).ToInt64();
    style = (style & ~0x80C40000L) | 0x40000000L;
    SetWindowLongPtr(h, -16, new IntPtr(style));
    SetParent(h, owner);
  }
  // 사이트 화면(Chrome_RenderWidgetHostHWND)이 x, y, w, h에 오도록 옮기고, 그 바깥(제목 줄, 가장자리)을 잘라 낸다.
  public static void Place(IntPtr h, IntPtr owner, int x, int y, int w, int hh) {
    Adopt(h, owner);
    int l = 7, t = 30, r = 7, b = 7;   // 사이트 화면을 찾지 못했을 때 쓰는 Chrome 앱 창의 보통 두께(100% 배율)
    RECT outer, inner;
    IntPtr content = Content(h);
    if (content != IntPtr.Zero && GetWindowRect(h, out outer) && GetWindowRect(content, out inner)) {
      l = inner.L - outer.L; t = inner.T - outer.T; r = outer.R - inner.R; b = outer.B - inner.B;
    }
    // 맨 위(HWND_TOP)에 두어 앱의 웹 화면 위에 보이게 한다. SWP_NOACTIVATE | SWP_SHOWWINDOW
    SetWindowPos(h, IntPtr.Zero, x - l, y - t, w + l + r, hh + t + b, 0x0010 | 0x0040);
    SetWindowRgn(h, CreateRectRgn(l, t, l + w, t + hh), true);
  }
  public static void Detach(IntPtr h) {
    ShowWindow(h, 0);
    SetWindowRgn(h, IntPtr.Zero, false);
    long style = GetWindowLongPtr(h, -16).ToInt64();
    SetWindowLongPtr(h, -16, new IntPtr((style & ~0x40000000L) | 0x80000000L));
    SetParent(h, IntPtr.Zero);
  }
}
'@
[PgWin]::DpiAware()
function Reply($obj) { [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
Reply @{ ready = $true }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    $c = $line | ConvertFrom-Json
    $h = if ($c.hwnd) { [IntPtr]::new([long]$c.hwnd) } else { [IntPtr]::Zero }
    $o = if ($c.owner) { [IntPtr]::new([long]$c.owner) } else { [IntPtr]::Zero }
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
          [PgWin]::Place($w, $o, $c.x, $c.y, $c.w, $c.h)
          Reply @{ hwnd = [string]$found }
        } else { Reply @{ hwnd = $null } }
      }
      'place' { if ([PgWin]::IsWindow($h)) { [PgWin]::Place($h, $o, $c.x, $c.y, $c.w, $c.h) }; Reply @{ ok = $true } }
      'hide' { if ([PgWin]::IsWindow($h)) { [PgWin]::ShowWindow($h, 0) | Out-Null }; Reply @{ ok = $true } }
      'detach' { if ([PgWin]::IsWindow($h)) { [PgWin]::Detach($h) }; Reply @{ ok = $true } }
      'focus' { if ([PgWin]::IsWindow($h)) { [PgWin]::Dismiss($h, $o) | Out-Null; [PgWin]::Focus($h) }; Reply @{ ok = $true } }
      'unfocus' { if ([PgWin]::IsWindow($h)) { [PgWin]::Dismiss($h, $o) | Out-Null; [PgWin]::Unfocus($h, $o) }; Reply @{ ok = $true } }
      'popups' { $n = if ([PgWin]::IsWindow($h)) { [PgWin]::Dismiss($h, $o) } else { 0 }; Reply @{ closed = $n } }
      'command' { if ([PgWin]::IsWindow($h)) { [PgWin]::PostMessage($h, 0x0319, $h, [IntPtr]::new([long]$c.app -shl 16)) | Out-Null }; Reply @{ ok = $true } }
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
 * - open(browser, url, rect): 브라우저 앱 모드 창을 열어 패널의 rect 자리에 끼워 넣는다.
 * - update({ visible, rect }): 화면이 알려 주는 패널 자리. 보이지 않으면 창을 숨긴다.
 * 자식 창이라 앱 창을 옮기거나 최소화하면 Windows가 함께 옮기고 숨긴다. 패널 자리가 바뀔 때만 다시 맞추면 된다.
 */
const createDock = (win, { onClosed }) => {
  const helper = process.platform === 'win32' ? createHelper() : null;
  const handle = win.getNativeWindowHandle();
  const owner = String(handle.length >= 8 ? handle.readBigUInt64LE(0) : handle.readUInt32LE(0));
  let hwnd = null;
  let rect = null;        // 플레이그라운드 창 안의 CSS 픽셀 사각형
  let visible = true;
  let busy = false;       // 명령이 도우미에 가 있는 동안 다음 것은 미뤄 두고, 끝나면 가장 최근 것만 보낸다.
  let again = false;
  let aliveTimer = 0;

  /** CSS 픽셀 사각형을 플레이그라운드 창 안쪽의 물리 픽셀 사각형으로 바꾼다. */
  const toClient = (r) => {
    const scale = win.webContents.getZoomFactor() * screen.getDisplayMatching(win.getBounds()).scaleFactor;
    return {
      x: Math.round(r.x * scale),
      y: Math.round(r.y * scale),
      w: Math.max(1, Math.round(r.width * scale)),
      h: Math.max(1, Math.round(r.height * scale)),
    };
  };

  const sync = async () => {
    if (!helper || !hwnd || !rect || win.isDestroyed()) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    if (visible) await helper.send({ cmd: 'place', hwnd, owner, ...toClient(rect) });
    else await helper.send({ cmd: 'hide', hwnd });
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

  // 다른 배율의 모니터로 옮기면 물리 픽셀 자리가 달라지므로 다시 맞춘다.
  win.on('moved', sync);

  // 자식 창(브라우저)을 누르면 Windows가 부모에게 WM_PARENTNOTIFY로 알려 준다. 그때 키보드 초점을 브라우저로 넘긴다.
  // 앱 화면을 누르면 화면(samples.js)이 알려 주고, 앱이 초점을 되찾는다(focusApp).
  if (helper && typeof win.hookWindowMessage === 'function') {
    win.hookWindowMessage(0x0210, (wParam) => {
      const message = wParam.readUInt16LE(0);
      if (hwnd && visible && (message === 0x0201 || message === 0x0204 || message === 0x0207)) {
        browserFocused = true;
        helper.send({ cmd: 'focus', hwnd, owner });
      }
    });
  }
  // 앱 창이 닫히기 직전에 브라우저 창을 빼내 둔다. 자식 창인 채로 두면 앱 창과 함께 부서진다.
  // 저장하지 않은 프로젝트를 물을 때 사용자가 취소해 앱 창이 남으면 다시 끼워 넣는다.
  win.on('close', () => {
    if (!hwnd) return;
    helper.send({ cmd: 'detach', hwnd });
    setTimeout(() => { if (!win.isDestroyed()) sync(); }, 1500);
  });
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
    // 이미 끼워 둔 창이 있으면 새로 열지 않고 그 창을 보인다.
    if (hwnd && (await helper.send({ cmd: 'alive', hwnd })).alive) {
      await sync();
      return { placed: true };
    }
    // 처음에는 화면 밖에 열어, 자식 창으로 넣기 전의 떠 있는 모습이 잠깐 보이지 않게 한다.
    const args = [`--app=${url}`, '--new-window', '--window-position=-32000,-32000', '--window-size=800,600']
      .map((arg) => `"${arg}"`).join(' ');
    const reply = await helper.send({ cmd: 'launch', file: browser.file, exe: browser.exe, args, owner, ...toClient(r) });
    if (reply.error === 'exit') {
      // 도우미를 띄우지 못했다(PowerShell을 쓸 수 없는 경우 등). 패널에 넣지 못하고 브라우저 창만 연다.
      spawn(browser.file, [`--app=${url}`, '--new-window'], { detached: true, stdio: 'ignore' }).unref();
      return { placed: false };
    }
    if (!reply.hwnd) return { placed: false };
    hwnd = reply.hwnd;
    // 막 열린 브라우저는 창 틀을 바꾼 뒤 화면 배치를 조금 늦게 마친다. 사이트 화면의 두께를 다시 재서 맞춘다.
    setTimeout(sync, 300);
    setTimeout(sync, 1000);
    // 브라우저 창이 스스로 닫히면(사이트가 창을 닫는 등) 더는 붙들지 않는다.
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

  // 키보드 초점은 브라우저에 넘겼을 때만 되돌린다.
  let browserFocused = false;
  const focusApp = () => {
    if (!hwnd || win.isDestroyed()) return;
    // 다운로드 말풍선은 앱 화면에 있는 동안 받기가 끝나도 뜨므로, 앱 화면을 누를 때마다 닫아 본다.
    if (browserFocused) {
      browserFocused = false;
      helper.send({ cmd: 'unfocus', hwnd, owner });
    } else {
      helper.send({ cmd: 'popups', hwnd, owner });
    }
  };

  /** 끼워 둔 브라우저에 뒤로(back), 새로고침(reload)을 보낸다. */
  const navigate = async (action) => {
    const app = { back: 1, forward: 2, reload: 3 }[action];
    if (!helper || !hwnd || !app) return false;
    await helper.send({ cmd: 'command', hwnd, app });
    return true;
  };

  /**
   * 사이트 처음 화면으로: 앱 모드 창에는 주소창이 없어 다른 주소로 보낼 길이 없으므로, 창을 닫고 처음 주소로 다시 연다.
   * SampleFocus는 같은 컴퓨터에서 한 곳에만 열 수 있어서 옛 창이 닫힌 뒤에 연다.
   */
  const restart = async (browser, url) => {
    if (!helper || !hwnd) return { placed: false };
    const old = hwnd;
    forget();
    await helper.send({ cmd: 'close', hwnd: old });
    for (let i = 0; i < 30; i += 1) {
      if (!(await helper.send({ cmd: 'alive', hwnd: old })).alive) break;
      await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    return open(browser, url, rect);
  };

  return { open, update, focusApp, navigate, restart, isDocked: () => Boolean(hwnd) };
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

/** 끼워 둔 브라우저 창을 사이트 처음 화면으로 다시 연다. */
const restartBrowser = async (dock, url) => {
  const browser = findBrowser();
  if (!browser) return { placed: false };
  return dock.restart(browser, url);
};

module.exports = { findBrowser, downloadDirOf, openInBrowser, restartBrowser, createDock };
