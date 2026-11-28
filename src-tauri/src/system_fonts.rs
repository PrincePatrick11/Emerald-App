//! The family names of the fonts installed on this machine, for the font
//! choices next to the app's own (Settings, the export menu). Names only: the
//! WebView finds a family by its name itself, so no font file is read or
//! handed to the page. Read the way the WebView reads them — DirectWrite on
//! Windows, Core Text on macOS — so a listed name is one the WebView matches.

use std::sync::OnceLock;

/// Read once per start: the list does not change often enough to scan again,
/// and a font installed meanwhile shows up after a restart.
static FAMILIES: OnceLock<Vec<String>> = OnceLock::new();

#[tauri::command]
pub async fn system_font_families() -> Vec<String> {
    if let Some(families) = FAMILIES.get() {
        return families.clone();
    }
    let families = tokio::task::spawn_blocking(|| tidy(read_families()))
        .await
        .unwrap_or_default();
    FAMILIES.get_or_init(|| families).clone()
}

/// Sorted case-insensitively, without duplicates, without empty names and
/// without the hidden ones a system keeps for itself (macOS: `.SF NS`; the
/// vertical `@` variants older Windows APIs list).
fn tidy(families: Vec<String>) -> Vec<String> {
    let mut families: Vec<String> = families
        .into_iter()
        .map(|name| name.trim().to_string())
        .filter(|name| {
            !name.is_empty() && !name.starts_with('.') && !name.starts_with('@') && !name.chars().any(char::is_control)
        })
        .collect();
    families.sort_by_key(|name| name.to_lowercase());
    families.dedup_by(|a, b| a.to_lowercase() == b.to_lowercase());
    families
}

#[cfg(target_os = "windows")]
fn read_families() -> Vec<String> {
    use windows::core::w;
    use windows::Win32::Graphics::DirectWrite::{
        DWriteCreateFactory, IDWriteFactory, IDWriteFontCollection, IDWriteLocalizedStrings, DWRITE_FACTORY_TYPE_SHARED,
    };

    /// The English name where the font has one, else its first.
    unsafe fn name_of(names: &IDWriteLocalizedStrings) -> Option<String> {
        unsafe {
            let mut index = 0u32;
            let mut exists = windows::core::BOOL(0);
            if names.FindLocaleName(w!("en-us"), &mut index, &mut exists).is_err() || !exists.as_bool() {
                index = 0;
            }
            let len = names.GetStringLength(index).ok()? as usize;
            let mut buffer = vec![0u16; len + 1];
            names.GetString(index, &mut buffer).ok()?;
            Some(String::from_utf16_lossy(&buffer[..len]))
        }
    }

    let read = || -> windows::core::Result<Vec<String>> {
        unsafe {
            let factory: IDWriteFactory = DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)?;
            let mut collection: Option<IDWriteFontCollection> = None;
            factory.GetSystemFontCollection(&mut collection, false)?;
            let Some(collection) = collection else { return Ok(Vec::new()) };
            let mut families = Vec::new();
            for i in 0..collection.GetFontFamilyCount() {
                let Ok(family) = collection.GetFontFamily(i) else { continue };
                if let Some(name) = family.GetFamilyNames().ok().and_then(|names| name_of(&names)) {
                    families.push(name);
                }
            }
            Ok(families)
        }
    };
    read().unwrap_or_else(|err| {
        eprintln!("[system_fonts] could not read the installed fonts: {err}");
        Vec::new()
    })
}

#[cfg(target_os = "macos")]
fn read_families() -> Vec<String> {
    use objc2::rc::Retained;
    use objc2_foundation::{NSArray, NSString};

    #[link(name = "CoreText", kind = "framework")]
    unsafe extern "C" {
        /// A `CFArrayRef` of `CFStringRef` the caller owns (Create rule),
        /// toll-free bridged to `NSArray<NSString>`.
        fn CTFontManagerCopyAvailableFontFamilyNames() -> *mut NSArray<NSString>;
    }

    // A worker thread has no autorelease pool of its own; the enumeration may autorelease.
    objc2::rc::autoreleasepool(|_| unsafe {
        let Some(array) = Retained::from_raw(CTFontManagerCopyAvailableFontFamilyNames()) else {
            return Vec::new();
        };
        array.iter().map(|name| name.to_string()).collect()
    })
}

/// Linux is not supported; the choice then holds the app's fonts alone.
#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn read_families() -> Vec<String> {
    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::tidy;

    #[test]
    fn tidy_sorts_dedups_and_drops_hidden_names() {
        let raw = ["Verdana", "arial", "Arial", " ", ".SF NS", "@MS Gothic", "Georgia ", "Bad\nName"]
            .map(String::from)
            .to_vec();
        assert_eq!(tidy(raw), ["arial", "Georgia", "Verdana"]);
    }

    #[cfg(any(target_os = "windows", target_os = "macos"))]
    #[test]
    fn reads_the_installed_fonts() {
        let families = tidy(super::read_families());
        assert!(!families.is_empty(), "no installed font found");
    }
}
