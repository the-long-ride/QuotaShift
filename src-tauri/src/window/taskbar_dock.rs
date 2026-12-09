//! Docks the `taskbar` webview window as a compact strip inside the Windows taskbar,
//! just left of the notification area (like the Widgets/weather button).

use std::sync::atomic::{AtomicBool, AtomicU64, AtomicU8, Ordering};

#[cfg(target_os = "windows")]
mod win32_ffi;
#[cfg(target_os = "windows")]
mod windows_impl;

pub const TASKBAR_LABEL: &str = "taskbar";
pub const OVERLAY_LABEL: &str = "overlay";
const DEFAULT_CONTENT: (f64, f64) = (120.0, 36.0);

static DISPLAY_MODE_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static TASKBAR_ACTIVE: AtomicBool = AtomicBool::new(false);
static WATCHER_RUNNING: AtomicBool = AtomicBool::new(false);
static CONTENT_WIDTH: AtomicU64 = AtomicU64::new(0);
static CONTENT_HEIGHT: AtomicU64 = AtomicU64::new(0);
static CURRENT_EDGE: AtomicU8 = AtomicU8::new(0);
/// Matches Win32 `RECT`; passed directly to `GetWindowRect` / `GetMonitorInfoW`.
#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct Rect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

impl Rect {
    pub fn width(&self) -> i32 {
        self.right - self.left
    }
    pub fn height(&self) -> i32 {
        self.bottom - self.top
    }
    pub fn is_empty(&self) -> bool {
        self.width() <= 0 || self.height() <= 0
    }
    /// Half-open containment, like Win32 `PtInRect`.
    pub fn contains(&self, x: i32, y: i32) -> bool {
        x >= self.left && x < self.right && y >= self.top && y < self.bottom
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Edge {
    Bottom,
    Top,
    Left,
    Right,
}

impl Edge {
    pub fn as_str(self) -> &'static str {
        match self {
            Edge::Bottom => "bottom",
            Edge::Top => "top",
            Edge::Left => "left",
            Edge::Right => "right",
        }
    }

    #[cfg(any(target_os = "windows", test))]
    fn code(self) -> u8 {
        match self {
            Edge::Bottom => 0,
            Edge::Top => 1,
            Edge::Left => 2,
            Edge::Right => 3,
        }
    }

    fn from_code(code: u8) -> Self {
        match code {
            1 => Edge::Top,
            2 => Edge::Left,
            3 => Edge::Right,
            _ => Edge::Bottom,
        }
    }
}

/// Which monitor edge the taskbar is docked to.
pub fn detect_edge(taskbar: Rect, monitor: Rect) -> Edge {
    if taskbar.width() >= taskbar.height() {
        if taskbar.top <= monitor.top && taskbar.bottom < monitor.bottom {
            Edge::Top
        } else {
            Edge::Bottom
        }
    } else if taskbar.left <= monitor.left && taskbar.right < monitor.right {
        Edge::Left
    } else {
        Edge::Right
    }
}

/// Physical rect of the strip: inset 2px inside the taskbar, ending just before the tray.
/// `content` is the strip's logical (CSS px) size; `scale` the monitor DPI scale.
pub fn compute_strip_rect(
    edge: Edge,
    taskbar: Rect,
    tray: Option<Rect>,
    content: (f64, f64),
    scale: f64,
) -> Rect {
    let scale = if scale.is_finite() && scale > 0.0 {
        scale
    } else {
        1.0
    };
    let px = |v: f64| (v * scale).round() as i32;
    // Content is rounded up so a fractional DPI scale never clips the last pixel of text.
    let content_px = |v: f64| (v * scale).ceil() as i32;
    let (cw, ch) = content;
    let (left, top, w, h) = match edge {
        Edge::Bottom | Edge::Top => {
            let h = (taskbar.height() - px(4.0)).max(1);
            let w = content_px(cw).max(1).min(taskbar.width());
            let anchor = tray
                .filter(|t| !t.is_empty())
                .map_or(taskbar.right, |t| t.left);
            (anchor - w - px(2.0), taskbar.top + px(2.0), w, h)
        }
        Edge::Left | Edge::Right => {
            let w = (taskbar.width() - px(4.0)).max(1);
            let h = content_px(ch).max(1).min(taskbar.height());
            let anchor = tray
                .filter(|t| !t.is_empty())
                .map_or(taskbar.bottom, |t| t.top);
            (taskbar.left + px(2.0), anchor - h - px(2.0), w, h)
        }
    };
    let x = left.clamp(taskbar.left, (taskbar.right - w).max(taskbar.left));
    let y = top.clamp(taskbar.top, (taskbar.bottom - h).max(taskbar.top));
    Rect {
        left: x,
        top: y,
        right: x + w,
        bottom: y + h,
    }
}

pub fn normalize_display_mode(mode: &str) -> &'static str {
    match mode {
        "none" => "none",
        "circle" => "circle",
        "taskbar" if cfg!(target_os = "windows") => "taskbar",
        _ => "overlay",
    }
}

/// Returns true when the taskbar strip needs `SetWindowPos(..., HWND_TOPMOST, ...)` because
/// it lost the `WS_EX_TOPMOST` style or sank below `Shell_TrayWnd` in the topmost Z-order band.
pub fn should_raise_strip(is_topmost: bool, is_above_taskbar: bool) -> bool {
    !is_topmost || !is_above_taskbar
}

/// Revalidate the *actual* HWND bounds on every watcher pass. Explorer, DPI
/// changes and taskbar re-layout can move a strip without changing the target.
#[cfg(any(target_os = "windows", test))]
fn should_reposition_strip(actual: Option<Rect>, desired: Rect) -> bool {
    actual != Some(desired)
}

fn content_size() -> (f64, f64) {
    let w = f64::from_bits(CONTENT_WIDTH.load(Ordering::Relaxed));
    let h = f64::from_bits(CONTENT_HEIGHT.load(Ordering::Relaxed));
    let ok = |v: f64| v.is_finite() && v > 0.0;
    (
        if ok(w) { w } else { DEFAULT_CONTENT.0 },
        if ok(h) { h } else { DEFAULT_CONTENT.1 },
    )
}

#[tauri::command]
pub async fn set_display_mode(
    app_handle: tauri::AppHandle,
    mode: String,
) -> Result<String, String> {
    let _transition = DISPLAY_MODE_LOCK.lock().await;
    let mode = normalize_display_mode(&mode);
    let overlay_on = mode == "overlay" || mode == "circle";
    let taskbar_on = mode == "taskbar";
    if !taskbar_on {
        TASKBAR_ACTIVE.store(false, Ordering::SeqCst);
    }
    let result =
        super::secondary_windows::apply_display_mode_windows(&app_handle, overlay_on, taskbar_on)
            .await;
    let start_watcher = match result {
        Ok(value) => value,
        Err(error) => {
            TASKBAR_ACTIVE.store(false, Ordering::SeqCst);
            crate::logger::log_error("window", &error);
            return Err(error);
        }
    };
    TASKBAR_ACTIVE.store(start_watcher, Ordering::SeqCst);
    if start_watcher {
        spawn_watcher(app_handle);
    }
    Ok(mode.to_string())
}

#[tauri::command]
pub fn get_taskbar_edge() -> &'static str {
    Edge::from_code(CURRENT_EDGE.load(Ordering::Relaxed)).as_str()
}

#[tauri::command]
pub fn set_taskbar_content_size(width: f64, height: f64) {
    if width.is_finite() && width > 0.0 {
        CONTENT_WIDTH.store(width.to_bits(), Ordering::Relaxed);
    }
    if height.is_finite() && height > 0.0 {
        CONTENT_HEIGHT.store(height.to_bits(), Ordering::Relaxed);
    }
}

fn spawn_watcher(app_handle: tauri::AppHandle) {
    if WATCHER_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        while TASKBAR_ACTIVE.load(Ordering::SeqCst) {
            place_strip(&app_handle);
            tokio::time::sleep(std::time::Duration::from_millis(500)).await;
        }
        WATCHER_RUNNING.store(false, Ordering::SeqCst);
        // A re-enable between the loop exit and the flag reset must not be lost.
        if TASKBAR_ACTIVE.load(Ordering::SeqCst) {
            spawn_watcher(app_handle);
        }
    });
}

#[cfg(target_os = "windows")]
fn place_strip(app_handle: &tauri::AppHandle) {
    use tauri::{Emitter, Manager};
    let Some(strip) = app_handle.get_webview_window(TASKBAR_LABEL) else {
        return;
    };
    let Some(geometry) = windows_impl::taskbar_geometry() else {
        let _ = strip.hide();
        return;
    };
    if geometry.auto_hide || geometry.fullscreen_foreground {
        let _ = strip.hide();
        return;
    }
    let edge = detect_edge(geometry.taskbar, geometry.monitor);
    if CURRENT_EDGE.swap(edge.code(), Ordering::Relaxed) != edge.code() {
        let _ = app_handle.emit_to(TASKBAR_LABEL, "taskbar-edge-changed", edge.as_str());
    }
    let scale = strip.scale_factor().unwrap_or(1.0);
    let rect = compute_strip_rect(edge, geometry.taskbar, geometry.tray, content_size(), scale);
    let Ok(handle) = raw_window_handle::HasWindowHandle::window_handle(&strip) else {
        let _ = strip.hide();
        return;
    };
    let raw_window_handle::RawWindowHandle::Win32(h) = handle.as_raw() else {
        let _ = strip.hide();
        return;
    };
    let strip_hwnd = h.hwnd.get() as *mut std::ffi::c_void;
    windows_impl::dock_to_taskbar(strip_hwnd, geometry.taskbar_hwnd);
    if !windows_impl::position_strip(strip_hwnd, rect) {
        let _ = strip.hide();
        return;
    }
    if !strip.is_visible().unwrap_or(false) {
        let _ = strip.show();
    }
    windows_impl::assert_topmost(strip_hwnd, geometry.taskbar_hwnd);
}

#[cfg(not(target_os = "windows"))]
fn place_strip(app_handle: &tauri::AppHandle) {
    use tauri::Manager;
    let _ = content_size();
    if let Some(strip) = app_handle.get_webview_window(TASKBAR_LABEL) {
        let _ = strip.hide();
    }
    TASKBAR_ACTIVE.store(false, Ordering::SeqCst);
}

#[cfg(test)]
mod tests;
