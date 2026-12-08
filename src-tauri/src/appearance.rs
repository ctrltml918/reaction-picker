use serde::Serialize;
use tauri::WebviewWindow;

#[derive(Serialize, Clone, Debug, PartialEq, Eq)]
pub struct SystemAppearance {
    pub theme: String,        // "dark" | "light"
    pub accent: String,       // "#rrggbb"
    pub high_contrast: bool,
}

impl Default for SystemAppearance {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            accent: "#0078d4".to_string(),
            high_contrast: false,
        }
    }
}

#[cfg(target_os = "windows")]
fn reg_read_dword(subkey: &str, value_name: &str) -> Option<u32> {
    use windows_sys::Win32::System::Registry::{
        RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD,
    };

    let subkey_w: Vec<u16> = subkey.encode_utf16().chain(Some(0)).collect();
    let value_w: Vec<u16> = value_name.encode_utf16().chain(Some(0)).collect();
    let mut data: u32 = 0;
    let mut size: u32 = std::mem::size_of::<u32>() as u32;

    let status = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            subkey_w.as_ptr(),
            value_w.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            &mut data as *mut u32 as *mut core::ffi::c_void,
            &mut size,
        )
    };

    if status == 0 {
        Some(data)
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
fn is_high_contrast_enabled() -> bool {
    use windows_sys::Win32::UI::Accessibility::{HCF_HIGHCONTRASTON, HIGHCONTRASTW};
    use windows_sys::Win32::UI::WindowsAndMessaging::{SystemParametersInfoW, SPI_GETHIGHCONTRAST};

    let mut hc = HIGHCONTRASTW {
        cbSize: std::mem::size_of::<HIGHCONTRASTW>() as u32,
        dwFlags: 0,
        lpszDefaultScheme: std::ptr::null_mut(),
    };
    let ok = unsafe {
        SystemParametersInfoW(
            SPI_GETHIGHCONTRAST,
            hc.cbSize,
            &mut hc as *mut HIGHCONTRASTW as *mut core::ffi::c_void,
            0,
        )
    };
    ok != 0 && (hc.dwFlags & HCF_HIGHCONTRASTON) != 0
}

#[cfg(target_os = "windows")]
pub fn get_system_appearance() -> SystemAppearance {
    use windows_sys::Win32::Graphics::Dwm::DwmGetColorizationColor;

    let apps_light = reg_read_dword(
        r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
        "AppsUseLightTheme",
    )
    .unwrap_or(0);
    let theme = if apps_light == 1 {
        "light".to_string()
    } else {
        "dark".to_string()
    };

    // Windows DWM AccentColor registry value is ABGR (0xAABBGGRR)
    let accent = if let Some(abgr) = reg_read_dword(r"Software\Microsoft\Windows\DWM", "AccentColor")
    {
        let r = (abgr & 0xff) as u8;
        let g = ((abgr >> 8) & 0xff) as u8;
        let b = ((abgr >> 16) & 0xff) as u8;
        format!("#{r:02x}{g:02x}{b:02x}")
    } else {
        let mut argb: u32 = 0;
        let mut opaque: i32 = 0;
        let hr = unsafe { DwmGetColorizationColor(&mut argb, &mut opaque) };
        if hr == 0 {
            let r = ((argb >> 16) & 0xff) as u8;
            let g = ((argb >> 8) & 0xff) as u8;
            let b = (argb & 0xff) as u8;
            format!("#{r:02x}{g:02x}{b:02x}")
        } else {
            "#0078d4".to_string()
        }
    };

    SystemAppearance {
        theme,
        accent,
        high_contrast: is_high_contrast_enabled(),
    }
}

#[cfg(not(target_os = "windows"))]
pub fn get_system_appearance() -> SystemAppearance {
    SystemAppearance::default()
}

#[cfg(target_os = "windows")]
pub fn apply_window_material(
    win: &WebviewWindow,
    material: &str,
    effective_theme: &str,
    opacity: u8,
    high_contrast: bool,
) {
    use windows_sys::Win32::Graphics::Dwm::DwmSetWindowAttribute;

    let is_dark = effective_theme != "light";

    if let Ok(hwnd) = win.hwnd() {
        let hwnd_ptr = hwnd.0 as _;
        let dark_mode: i32 = if is_dark { 1 } else { 0 };
        let corner_pref: i32 = 2; // DWMWCP_ROUND
        let border_color: u32 = if high_contrast {
            if is_dark { 0x00ffffff } else { 0x00000000 }
        } else if is_dark {
            0x003a3a3d
        } else {
            0x00d1d1d6
        };

        unsafe {
            // DWMWA_USE_IMMERSIVE_DARK_MODE = 20
            DwmSetWindowAttribute(
                hwnd_ptr,
                20,
                &dark_mode as *const i32 as *const core::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
            // DWMWA_WINDOW_CORNER_PREFERENCE = 33
            DwmSetWindowAttribute(
                hwnd_ptr,
                33,
                &corner_pref as *const i32 as *const core::ffi::c_void,
                std::mem::size_of::<i32>() as u32,
            );
            // DWMWA_BORDER_COLOR = 34
            DwmSetWindowAttribute(
                hwnd_ptr,
                34,
                &border_color as *const u32 as *const core::ffi::c_void,
                std::mem::size_of::<u32>() as u32,
            );
        }
    }

    // Clear previous vibrancy effects first so switching between Mica/Acrylic/Solid is clean
    let _ = window_vibrancy::clear_mica(win);
    let _ = window_vibrancy::clear_acrylic(win);

    if high_contrast || material == "solid" {
        return;
    }

    if material == "mica" {
        if window_vibrancy::apply_mica(win, Some(is_dark)).is_ok() {
            return;
        }
        // Fallback to acrylic on Windows 10 / unsupported builds
    }

    let alpha = ((opacity.clamp(20, 100) as f32 / 100.0) * 185.0).round() as u8;
    let tint = if is_dark {
        (24, 24, 28, alpha)
    } else {
        (244, 244, 248, alpha)
    };
    let _ = window_vibrancy::apply_acrylic(win, Some(tint));
}

#[cfg(not(target_os = "windows"))]
pub fn apply_window_material(
    _win: &WebviewWindow,
    _material: &str,
    _effective_theme: &str,
    _opacity: u8,
    _high_contrast: bool,
) {
}
