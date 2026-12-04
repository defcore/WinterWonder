'use strict';
// Win32 access through koffi: visible top-level windows (front to back) and key state.
// Only bounds and styles are read; no special permissions are required.

const koffi = require('koffi');
const os = require('os');

const user32 = koffi.load('user32.dll');
const dwmapi = koffi.load('dwmapi.dll');
const kernel32 = koffi.load('kernel32.dll');

const RECT = koffi.struct('WW_RECT', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const EnumProc = koffi.proto('bool __stdcall WW_EnumWindowsProc(intptr_t hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(WW_EnumWindowsProc *cb, intptr_t lParam)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsIconic = user32.func('bool __stdcall IsIconic(intptr_t hwnd)');
const IsZoomed = user32.func('bool __stdcall IsZoomed(intptr_t hwnd)');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr_t hwnd)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)');
const GetClassNameW = user32.func('int __stdcall GetClassNameW(intptr_t hwnd, void *buf, int max)');
const GetWindowTextLengthW = user32.func('int __stdcall GetWindowTextLengthW(intptr_t hwnd)');
const GetAsyncKeyState = user32.func('int16 __stdcall GetAsyncKeyState(int vKey)');
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');
const QueryFullProcessImageNameW = kernel32.func('bool __stdcall QueryFullProcessImageNameW(intptr_t h, uint32 flags, void *buf, _Inout_ uint32 *size)');
const DwmGetRect = dwmapi.func('DwmGetWindowAttribute', 'long', ['intptr_t', 'uint32', koffi.out(koffi.pointer(RECT)), 'uint32']);
const DwmGetInt = dwmapi.func('DwmGetWindowAttribute', 'long', ['intptr_t', 'uint32', koffi.out(koffi.pointer('int')), 'uint32']);

const GWL_EXSTYLE = -20;
const WS_EX_TOOLWINDOW = 0x80;
const WS_EX_APPWINDOW = 0x40000;
const WS_EX_TRANSPARENT = 0x20;
const WS_EX_NOACTIVATE = 0x08000000;
const DWMWA_EXTENDED_FRAME_BOUNDS = 9;
const DWMWA_CLOAKED = 14;
const DWMWA_WINDOW_CORNER_PREFERENCE = 33;
const DWMWCP_DONOTROUND = 1, DWMWCP_ROUNDSMALL = 3;

// Windows 11 (build 22000+) rounds the corners of normal windows; Windows 10 does not.
const ROUNDED_CORNERS = Number(os.release().split('.')[2] || 0) >= 22000;

/**
 * Radius of a window's rounded top corners in DIP (DWM scales it with the DPI).
 * Maximized windows and windows that opted out are square.
 */
function cornerRadius(hwnd) {
  if (!ROUNDED_CORNERS || IsZoomed(hwnd)) return 0;
  const pref = [0];
  if (DwmGetInt(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, pref, 4) === 0) {
    if (pref[0] === DWMWCP_DONOTROUND) return 0;
    if (pref[0] === DWMWCP_ROUNDSMALL) return 4;
  }
  return 8;
}

const IGNORED_CLASSES = new Set([
  'Progman', 'WorkerW', 'Shell_TrayWnd', 'Shell_SecondaryTrayWnd', 'NotifyIconOverflowWindow',
  'Windows.UI.Core.CoreWindow', 'XamlExplorerHostIslandWindow', 'TopLevelWindowForOverflowXamlIsland',
]);

const classBuf = Buffer.alloc(512);

function className(hwnd) {
  const len = GetClassNameW(hwnd, classBuf, 256);
  return len > 0 ? classBuf.toString('utf16le', 0, len * 2) : '';
}

/** Returns visible application windows in physical pixels, front-most first. */
function listWindows(ownPid) {
  const out = [];
  EnumWindows((hwnd) => {
    try {
      if (!IsWindowVisible(hwnd) || IsIconic(hwnd)) return true;
      const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
      if ((ex & WS_EX_TOOLWINDOW) && !(ex & WS_EX_APPWINDOW)) return true;
      if (ex & (WS_EX_TRANSPARENT | WS_EX_NOACTIVATE)) return true;
      const pid = [0];
      GetWindowThreadProcessId(hwnd, pid);
      if (pid[0] === ownPid) return true;
      const cloaked = [0];
      if (DwmGetInt(hwnd, DWMWA_CLOAKED, cloaked, 4) === 0 && cloaked[0] !== 0) return true;
      if (GetWindowTextLengthW(hwnd) === 0) return true;
      if (IGNORED_CLASSES.has(className(hwnd))) return true;
      const r = {};
      if (DwmGetRect(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, r, 16) !== 0) return true;
      const width = r.right - r.left, height = r.bottom - r.top;
      if (width < 80 || height < 40) return true;
      out.push({ id: Number(hwnd), x: r.left, y: r.top, width, height, corner: cornerRadius(hwnd) });
    } catch (_) {
      // Ignore windows that disappear while enumerating.
    }
    return true;
  }, 0);
  return out;
}

function windowExists(id) {
  return !!IsWindow(id);
}

const PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
const pathBuf = Buffer.alloc(2048);
const appCache = new Map();

/** Executable file name of a process, lower case ('' when it cannot be read). */
function exeName(pid) {
  const h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
  if (!h) return '';
  try {
    const size = [1024];
    if (!QueryFullProcessImageNameW(h, 0, pathBuf, size)) return '';
    const full = pathBuf.toString('utf16le', 0, size[0] * 2);
    return full.slice(full.lastIndexOf('\\') + 1).toLowerCase();
  } finally {
    CloseHandle(h);
  }
}

/**
 * Stable identity of a window's app: executable name and window class, e.g. "chrome.exe|Chrome_WidgetWin_1".
 * Used to find a decorated window again after a reboot, when window handles have changed.
 */
function windowApp(id) {
  const pid = [0];
  GetWindowThreadProcessId(id, pid);
  const key = `${id}:${pid[0]}`; // handles can be reused by another process later
  if (appCache.has(key)) return appCache.get(key);
  const app = `${exeName(pid[0])}|${className(id)}`;
  if (appCache.size > 2000) appCache.clear();
  appCache.set(key, app);
  return app;
}

function isKeyDown(vk) {
  return (GetAsyncKeyState(vk) & 0x8000) !== 0;
}

const VK_SHIFT = 0x10, VK_CONTROL = 0x11, VK_MENU = 0x12;

function shovelKeysDown(mode) {
  const ctrl = isKeyDown(VK_CONTROL), shift = isKeyDown(VK_SHIFT), alt = isKeyDown(VK_MENU);
  switch (mode) {
    case 'ctrl': return ctrl && !shift && !alt;
    case 'alt': return alt && !ctrl && !shift;
    default: return ctrl && shift && !alt;
  }
}

module.exports = { listWindows, windowExists, windowApp, shovelKeysDown };
