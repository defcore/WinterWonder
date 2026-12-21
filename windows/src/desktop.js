'use strict';
// Win32 access for the live wallpaper through koffi:
//  - attach() puts a window behind the desktop icons (in front of Explorer's wallpaper),
//  - desktopIcons() reads where the desktop icons are,
//  - restoreWallpaper() makes Explorer paint the normal wallpaper again.
// Coordinates are physical pixels on the virtual screen.

const koffi = require('koffi');

const user32 = koffi.load('user32.dll');
const kernel32 = koffi.load('kernel32.dll');

const POINT = koffi.struct('WW_DESK_POINT', { x: 'long', y: 'long' });
const EnumProc = koffi.proto('bool __stdcall WW_DesktopEnumProc(intptr_t hwnd, intptr_t lParam)');

const EnumWindows = user32.func('bool __stdcall EnumWindows(WW_DesktopEnumProc *cb, intptr_t lParam)');
const FindWindowW = user32.func('intptr_t __stdcall FindWindowW(str16 cls, str16 title)');
const FindWindowExW = user32.func('intptr_t __stdcall FindWindowExW(intptr_t parent, intptr_t after, str16 cls, str16 title)');
const SendMessageTimeoutW = user32.func('intptr_t __stdcall SendMessageTimeoutW(intptr_t hwnd, uint32 msg, uintptr_t w, intptr_t l, uint32 flags, uint32 timeout, _Out_ uintptr_t *result)');
const SetParent = user32.func('intptr_t __stdcall SetParent(intptr_t child, intptr_t parent)');
const GetParent = user32.func('intptr_t __stdcall GetParent(intptr_t hwnd)');
const SetWindowPos = user32.func('bool __stdcall SetWindowPos(intptr_t hwnd, intptr_t after, int x, int y, int cx, int cy, uint32 flags)');
const GetWindowLongPtrW = user32.func('intptr_t __stdcall GetWindowLongPtrW(intptr_t hwnd, int index)');
const SetWindowLongPtrW = user32.func('intptr_t __stdcall SetWindowLongPtrW(intptr_t hwnd, int index, intptr_t value)');
const SetLayeredWindowAttributes = user32.func('bool __stdcall SetLayeredWindowAttributes(intptr_t hwnd, uint32 key, uint8 alpha, uint32 flags)');
const ScreenToClient = user32.func('bool __stdcall ScreenToClient(intptr_t hwnd, _Inout_ WW_DESK_POINT *pt)');
const ClientToScreen = user32.func('bool __stdcall ClientToScreen(intptr_t hwnd, _Inout_ WW_DESK_POINT *pt)');
const IsWindowVisible = user32.func('bool __stdcall IsWindowVisible(intptr_t hwnd)');
const IsWindow = user32.func('bool __stdcall IsWindow(intptr_t hwnd)');
const GetWindowThreadProcessId = user32.func('uint32 __stdcall GetWindowThreadProcessId(intptr_t hwnd, _Out_ uint32 *pid)');
const SystemParametersInfoW = user32.func('bool __stdcall SystemParametersInfoW(uint32 action, uint32 param, void *pv, uint32 winIni)');
const OpenProcess = kernel32.func('intptr_t __stdcall OpenProcess(uint32 access, bool inherit, uint32 pid)');
const CloseHandle = kernel32.func('bool __stdcall CloseHandle(intptr_t h)');
const VirtualAllocEx = kernel32.func('intptr_t __stdcall VirtualAllocEx(intptr_t h, intptr_t addr, uintptr_t size, uint32 type, uint32 protect)');
const VirtualFreeEx = kernel32.func('bool __stdcall VirtualFreeEx(intptr_t h, intptr_t addr, uintptr_t size, uint32 type)');
const ReadProcessMemory = kernel32.func('bool __stdcall ReadProcessMemory(intptr_t h, intptr_t addr, void *buf, uintptr_t size, void *read)');
const WriteProcessMemory = kernel32.func('bool __stdcall WriteProcessMemory(intptr_t h, intptr_t addr, void *buf, uintptr_t size, void *written)');

const GWL_STYLE = -16;
const GWL_EXSTYLE = -20;
const WS_CHILD = 0x40000000;
const WS_POPUP = 0x80000000;
const WS_EX_LAYERED = 0x80000;
const LWA_ALPHA = 0x2;
const SWP_NOACTIVATE = 0x10;
const SWP_SHOWWINDOW = 0x40;
const SMTO_ABORTIFHUNG = 0x2;
const SPAWN_WORKERW = 0x052c; // undocumented Progman message that creates the wallpaper WorkerW
const LVM_GETITEMCOUNT = 0x1004;
const LVM_GETITEMRECT = 0x100e;
const LVIR_BOUNDS = 0;
const LVIR_LABEL = 2;
const PROCESS_VM_OPERATION = 0x8, PROCESS_VM_READ = 0x10, PROCESS_VM_WRITE = 0x20;
const MEM_COMMIT_RESERVE = 0x3000, MEM_RELEASE = 0x8000, PAGE_READWRITE = 0x4;
const SPI_GETDESKWALLPAPER = 0x73, SPI_SETDESKWALLPAPER = 0x14;

const send = (hwnd, msg, w, l, timeout = 1000) => {
  const out = [0];
  return SendMessageTimeoutW(hwnd, msg, w, l, SMTO_ABORTIFHUNG, timeout, out) ? out[0] : -1;
};

/** Window that holds the desktop icon view (SHELLDLL_DefView) and the view itself. */
function findIconView() {
  const progman = FindWindowW('Progman', null);
  let view = progman ? FindWindowExW(progman, 0, 'SHELLDLL_DefView', null) : 0;
  if (view) return { holder: progman, view, progman, raised: true };
  // Classic layout (Windows 10, Windows 11 before 24H2): the view lives in a top-level WorkerW.
  let holder = 0;
  EnumWindows((h) => {
    const v = FindWindowExW(h, 0, 'SHELLDLL_DefView', null);
    if (v) {
      holder = h;
      view = v;
      return false;
    }
    return true;
  }, 0);
  return view ? { holder, view, progman, raised: false } : null;
}

/**
 * Puts a window behind the desktop icons, covering `rect` (physical pixels on the virtual screen).
 *  - Windows 11 24H2 and later ("raised desktop"): the icon view is a child of Progman; the window
 *    becomes a layered child of Progman placed directly below the icon view.
 *  - Older versions: Progman is asked to split off a WorkerW behind the icons and the window
 *    becomes its child.
 * Returns false when the desktop windows could not be found.
 */
function attach(hwnd, rect) {
  const progman = FindWindowW('Progman', null);
  if (!progman) return false;
  send(progman, SPAWN_WORKERW, 0xd, 0x1);
  send(progman, SPAWN_WORKERW, 0, 0);
  const found = findIconView();
  if (!found) return false;

  let parent;
  let after;
  if (found.raised) {
    parent = progman;
    after = found.view; // inserted below the icon view
  } else {
    parent = FindWindowExW(0, found.holder, 'WorkerW', null);
    if (!parent) return false;
    after = 0; // HWND_TOP within the WorkerW
  }

  const style = Number(GetWindowLongPtrW(hwnd, GWL_STYLE));
  SetWindowLongPtrW(hwnd, GWL_STYLE, (style | WS_CHILD) & ~WS_POPUP);
  if (found.raised) {
    // A plain child is not composited in the raised desktop tree; a layered one is.
    const ex = Number(GetWindowLongPtrW(hwnd, GWL_EXSTYLE));
    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED);
    SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
  }
  if (GetParent(hwnd) !== parent) SetParent(hwnd, parent);
  const pt = { x: rect.x, y: rect.y };
  ScreenToClient(parent, pt);
  SetWindowPos(hwnd, after, pt.x, pt.y, rect.width, rect.height, SWP_NOACTIVATE | SWP_SHOWWINDOW);
  return true;
}

/** True while the window still sits where attach() put it (Explorer restarts drop it). */
function isAttached(hwnd) {
  if (!IsWindow(hwnd)) return false;
  const parent = GetParent(hwnd);
  return !!parent && IsWindow(parent) && IsWindowVisible(parent);
}

const rectBuf = Buffer.alloc(16);

/**
 * Bounds (icon and label) of every desktop icon, in physical pixels on the virtual screen, with the
 * rectangle of the label alone as `label` (when it can be read).
 * The icon list view belongs to Explorer, so the rectangles are read through its memory.
 * Returns [] when the icons are hidden or cannot be read.
 */
function desktopIcons() {
  const found = findIconView();
  if (!found) return [];
  const list = FindWindowExW(found.view, 0, 'SysListView32', null);
  if (!list || !IsWindowVisible(list)) return [];
  const count = Math.min(send(list, LVM_GETITEMCOUNT, 0, 0, 300), 1000);
  if (count <= 0) return [];
  const pid = [0];
  GetWindowThreadProcessId(list, pid);
  const proc = OpenProcess(PROCESS_VM_OPERATION | PROCESS_VM_READ | PROCESS_VM_WRITE, false, pid[0]);
  if (!proc) return [];
  const remote = VirtualAllocEx(proc, 0, 16, MEM_COMMIT_RESERVE, PAGE_READWRITE);
  const out = [];
  try {
    if (!remote) return [];
    const origin = { x: 0, y: 0 };
    ClientToScreen(list, origin);
    // One rectangle of item i (LVIR_BOUNDS, LVIR_LABEL), or null; false when Explorer's memory cannot be used.
    const itemRect = (i, part) => {
      rectBuf.fill(0);
      rectBuf.writeInt32LE(part, 0);
      if (!WriteProcessMemory(proc, remote, rectBuf, 16, null)) return false;
      if (send(list, LVM_GETITEMRECT, i, remote, 200) <= 0) return null;
      if (!ReadProcessMemory(proc, remote, rectBuf, 16, null)) return false;
      const l = rectBuf.readInt32LE(0), t = rectBuf.readInt32LE(4), r = rectBuf.readInt32LE(8), b = rectBuf.readInt32LE(12);
      if (r <= l || b <= t) return null;
      return { x: l + origin.x, y: t + origin.y, width: r - l, height: b - t };
    };
    for (let i = 0; i < count; i++) {
      const bounds = itemRect(i, LVIR_BOUNDS);
      if (bounds === false) break;
      if (!bounds) continue;
      const label = itemRect(i, LVIR_LABEL);
      if (label === false) break;
      out.push(label ? { ...bounds, label } : bounds);
    }
  } finally {
    if (remote) VirtualFreeEx(proc, remote, 0, MEM_RELEASE);
    CloseHandle(proc);
  }
  return out;
}

/** Sets the current wallpaper again, so Explorer repaints it after our window is gone. */
function restoreWallpaper() {
  const buf = Buffer.alloc(2 * 520);
  if (!SystemParametersInfoW(SPI_GETDESKWALLPAPER, 520, buf, 0)) return;
  SystemParametersInfoW(SPI_SETDESKWALLPAPER, 0, buf, 0);
}

/** Native window handle of an Electron BrowserWindow as a number. */
function handleOf(win) {
  const b = win.getNativeWindowHandle();
  return Number(b.length >= 8 ? b.readBigUInt64LE(0) : b.readUInt32LE(0));
}

module.exports = { attach, isAttached, desktopIcons, restoreWallpaper, handleOf };
