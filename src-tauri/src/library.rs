use crate::settings::{LibraryFolder, SupportedFormats};
use image::ImageFormat;
use serde::Serialize;
use std::{
    collections::{HashMap, HashSet},
    fs,
    path::{Path, PathBuf},
    time::{Instant, SystemTime, UNIX_EPOCH},
};
use walkdir::WalkDir;

pub const THUMB_MAX_DIM: u32 = 320;
pub const RECENCY_WINDOW_SECS: u64 = 30 * 24 * 60 * 60;

#[derive(Clone)]
pub struct ScannedEntry {
    pub name: String,
    pub file_name: String,
    pub root_path: String,
    pub root_name: String,
    pub rel_dir: String,
    pub path: String,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    pub is_gif: bool,
    pub thumb_key: Option<String>,
}

#[derive(Default)]
pub struct ScanCache {
    pub root_signature: Vec<(String, String)>,
    pub formats: SupportedFormats,
    pub entries: Vec<ScannedEntry>,
    pub dir_mtimes: Vec<(PathBuf, Option<SystemTime>)>,
    pub dims_memo: HashMap<PathBuf, (u64, u64, u32, u32)>,
    pub last_scan_ms: u64,
    pub dirty: bool,
}

#[derive(Serialize, Clone, Debug)]
pub struct Reaction {
    pub name: String,      // file name without extension
    pub file_name: String, // full file name
    pub root_path: String, // root folder path
    pub root_name: String, // root display alias or folder name
    pub rel_dir: String,   // subfolder path relative to root ("" if root)
    pub path: String,
    pub thumb_path: Option<String>,
    pub width: u32,
    pub height: u32,
    pub bytes: u64,
    pub is_gif: bool,
    pub favorite: bool,
    pub last_used: Option<u64>,
    pub use_count: u32,
    pub tags: Vec<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct LibraryFolderInfo {
    pub path: String,
    pub name: Option<String>,
    pub display_name: String,
    pub enabled: bool,
    pub exists: bool,
    pub image_count: usize,
    pub is_default_import: bool,
    pub overlap_warning: Option<String>,
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

pub fn strip_unc_prefix(path: &Path) -> String {
    path.to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_string()
}

pub fn folder_display_name(folder: &LibraryFolder) -> String {
    if let Some(alias) = folder.name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        return alias.to_string();
    }
    Path::new(&folder.path)
        .file_name()
        .and_then(|s| s.to_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| folder.path.clone())
}

pub fn is_supported_image_with_formats(path: &Path, formats: &SupportedFormats) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .map(|x| formats.allows_ext(x))
        .unwrap_or(false)
}

pub fn is_supported_image(path: &Path) -> bool {
    is_supported_image_with_formats(path, &SupportedFormats::default())
}

pub fn is_gif_path(path: &Path) -> bool {
    path.extension()
        .and_then(|x| x.to_str())
        .map(|x| x.eq_ignore_ascii_case("gif"))
        .unwrap_or(false)
}

pub fn compute_rel_dir(root: &Path, file: &Path) -> String {
    file.parent()
        .and_then(|p| p.strip_prefix(root).ok())
        .map(|rel| {
            rel.components()
                .map(|c| c.as_os_str().to_string_lossy().into_owned())
                .collect::<Vec<_>>()
                .join("/")
        })
        .unwrap_or_default()
}

pub fn thumb_cache_key_from_meta(
    path: &Path,
    modified_secs: u64,
    len: u64,
    width: u32,
    height: u32,
    is_gif: bool,
) -> Option<String> {
    // GIFs always get a first-frame static thumbnail so the grid doesn't decode animated GIFs.
    if !is_gif && len < 48 * 1024 && width <= THUMB_MAX_DIM && height <= THUMB_MAX_DIM {
        return None;
    }
    let raw = format!("v2|{}|{}|{}|{}", path.to_string_lossy(), modified_secs, len, THUMB_MAX_DIM);
    Some(format!("{:016x}.webp", fnv1a64(raw.as_bytes())))
}

pub fn thumb_cache_key(path: &Path) -> Option<String> {
    let meta = fs::metadata(path).ok()?;
    let modified = meta
        .modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let len = meta.len();
    let is_gif = is_gif_path(path);
    let (w, h) = image::image_dimensions(path).unwrap_or((THUMB_MAX_DIM + 1, THUMB_MAX_DIM + 1));
    thumb_cache_key_from_meta(path, modified, len, w, h, is_gif)
}

pub fn scan_roots(
    folders: &[LibraryFolder],
    formats: &SupportedFormats,
    dims_memo: &mut HashMap<PathBuf, (u64, u64, u32, u32)>,
) -> (Vec<ScannedEntry>, Vec<(PathBuf, Option<SystemTime>)>, u64) {
    let started = Instant::now();
    let mut entries = Vec::new();
    let mut dir_mtimes = Vec::new();
    let mut seen_canon = HashSet::new();

    for folder in folders.iter().filter(|f| f.enabled) {
        let root = PathBuf::from(&folder.path);
        if !root.is_dir() {
            continue;
        }
        let root_name = folder_display_name(folder);
        let root_path_str = folder.path.clone();

        for entry in WalkDir::new(&root).into_iter().filter_map(Result::ok) {
            let ft = entry.file_type();
            if ft.is_dir() {
                let mtime = entry.metadata().ok().and_then(|m| m.modified().ok());
                dir_mtimes.push((entry.path().to_path_buf(), mtime));
                continue;
            }
            if !ft.is_file() || !is_supported_image_with_formats(entry.path(), formats) {
                continue;
            }

            let path_buf = entry.path().to_path_buf();
            let canon = fs::canonicalize(&path_buf).unwrap_or_else(|_| path_buf.clone());
            // First root wins when roots overlap
            if !seen_canon.insert(canon.clone()) {
                continue;
            }

            let meta = entry.metadata().ok();
            let modified_secs = meta
                .as_ref()
                .and_then(|m| m.modified().ok())
                .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
                .map(|d| d.as_secs())
                .unwrap_or(0);
            let bytes = meta.as_ref().map(|m| m.len()).unwrap_or(0);

            let (width, height) = match dims_memo.get(&canon) {
                Some(&(m, b, w, h)) if m == modified_secs && b == bytes => (w, h),
                _ => {
                    let (w, h) = image::image_dimensions(&path_buf).unwrap_or((1, 1));
                    let safe_w = w.max(1);
                    let safe_h = h.max(1);
                    dims_memo.insert(canon, (modified_secs, bytes, safe_w, safe_h));
                    (safe_w, safe_h)
                }
            };

            let name = path_buf
                .file_stem()
                .map(|s| s.to_string_lossy().into_owned())
                .unwrap_or_default();
            let file_name = entry.file_name().to_string_lossy().into_owned();
            let rel_dir = compute_rel_dir(&root, &path_buf);
            let is_gif = is_gif_path(&path_buf);
            let thumb_key = thumb_cache_key_from_meta(
                &path_buf,
                modified_secs,
                bytes,
                width,
                height,
                is_gif,
            );

            entries.push(ScannedEntry {
                name,
                file_name,
                root_path: root_path_str.clone(),
                root_name: root_name.clone(),
                rel_dir,
                path: path_buf.to_string_lossy().into_owned(),
                width,
                height,
                bytes,
                is_gif,
                thumb_key,
            });
        }
    }

    let elapsed_ms = started.elapsed().as_millis() as u64;
    (entries, dir_mtimes, elapsed_ms)
}

pub fn root_signature(folders: &[LibraryFolder]) -> Vec<(String, String)> {
    folders
        .iter()
        .filter(|f| f.enabled)
        .map(|f| (f.path.clone(), folder_display_name(f)))
        .collect()
}

pub fn cache_is_valid(
    cache: &ScanCache,
    folders: &[LibraryFolder],
    formats: &SupportedFormats,
) -> bool {
    let sig = root_signature(folders);
    if cache.dirty || cache.root_signature != sig || &cache.formats != formats {
        return false;
    }
    if sig.is_empty() {
        return true;
    }
    if cache.dir_mtimes.is_empty() {
        // Still re-check if any enabled directory came into existence
        return !folders.iter().filter(|f| f.enabled).any(|f| Path::new(&f.path).is_dir());
    }
    cache.dir_mtimes.iter().all(|(dir, expected_mtime)| {
        let current_mtime = fs::metadata(dir).ok().and_then(|m| m.modified().ok());
        &current_mtime == expected_mtime
    })
}

fn normalized_cmp_path(raw: &str) -> PathBuf {
    let p = PathBuf::from(raw);
    if let Ok(canon) = fs::canonicalize(&p) {
        return canon;
    }
    PathBuf::from(raw.trim().replace('/', "\\").trim_end_matches('\\').to_ascii_lowercase())
}

pub fn detect_overlapping_roots(folders: &[LibraryFolder]) -> HashMap<usize, String> {
    let mut warnings = HashMap::new();
    let enabled: Vec<(usize, PathBuf, String)> = folders
        .iter()
        .enumerate()
        .filter(|(_, f)| f.enabled && !f.path.trim().is_empty())
        .map(|(i, f)| (i, normalized_cmp_path(&f.path), folder_display_name(f)))
        .collect();

    for pos in 0..enabled.len() {
        let (idx_a, ref path_a, ref name_a) = enabled[pos];
        for (idx_b, path_b, name_b) in enabled.iter().skip(pos + 1) {
            if path_a == path_b {
                warnings.insert(
                    *idx_b,
                    format!("Duplicate of \"{name_a}\" — first folder wins."),
                );
            } else if path_b.starts_with(path_a) {
                warnings.insert(
                    *idx_b,
                    format!("Inside \"{name_a}\" — duplicates are skipped (first folder wins)."),
                );
            } else if path_a.starts_with(path_b) {
                warnings.insert(
                    *idx_b,
                    format!("Contains \"{name_a}\" — files in \"{name_a}\" are attributed there first."),
                );
                warnings.entry(idx_a).or_insert_with(|| {
                    format!("Overlaps with \"{name_b}\" — first folder in list takes precedence.")
                });
            }
        }
    }
    warnings
}

pub fn validate_inside_roots(roots: &[PathBuf], path: &str) -> Result<(PathBuf, PathBuf), String> {
    let file = PathBuf::from(path)
        .canonicalize()
        .map_err(|e| e.to_string())?;
    for raw_root in roots {
        if let Ok(root) = raw_root.canonicalize() {
            if file.starts_with(&root) {
                return Ok((root, file));
            }
        }
    }
    Err("outside any enabled reaction library folder".into())
}

pub fn resolve_import_dest(
    folders: &[LibraryFolder],
    default_import: Option<&str>,
    target_root: Option<&str>,
    fallback: &Path,
) -> Result<PathBuf, String> {
    let enabled: Vec<&LibraryFolder> = folders.iter().filter(|f| f.enabled).collect();
    if let Some(target) = target_root.map(str::trim).filter(|s| !s.is_empty()) {
        let target_cmp = normalized_cmp_path(target);
        if let Some(matched) = enabled
            .iter()
            .find(|f| normalized_cmp_path(&f.path) == target_cmp)
        {
            return Ok(PathBuf::from(&matched.path));
        }
    }
    if let Some(def) = default_import.map(str::trim).filter(|s| !s.is_empty()) {
        let def_cmp = normalized_cmp_path(def);
        if let Some(matched) = enabled
            .iter()
            .find(|f| normalized_cmp_path(&f.path) == def_cmp)
        {
            return Ok(PathBuf::from(&matched.path));
        }
    }
    if let Some(first) = enabled.first() {
        return Ok(PathBuf::from(&first.path));
    }
    Ok(fallback.to_path_buf())
}

pub fn unique_dest_path(dest_dir: &Path, file_name: &str) -> PathBuf {
    let candidate = dest_dir.join(file_name);
    if !candidate.exists() {
        return candidate;
    }
    let path = Path::new(file_name);
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("reaction");
    let ext = path.extension().and_then(|e| e.to_str());

    let mut idx = 1usize;
    loop {
        let next_name = match ext {
            Some(e) if !e.is_empty() => format!("{stem} ({idx}).{e}"),
            _ => format!("{stem} ({idx})"),
        };
        let next = dest_dir.join(next_name);
        if !next.exists() {
            return next;
        }
        idx += 1;
    }
}

pub fn sanitize_file_stem(raw_name: &str, original_ext: Option<&str>) -> Result<String, String> {
    // Check for trailing dot or space BEFORE trimming (Windows doesn't allow these)
    // Only trim leading whitespace for this check to preserve trailing dot/space
    let leading_trimmed = raw_name.trim_start();
    if leading_trimmed.ends_with('.') || leading_trimmed.ends_with(' ') {
        return Err("File name cannot end with a dot or space.".into());
    }

    let mut trimmed = leading_trimmed.trim_end().to_string();
    if let Some(ext) = original_ext {
        let suffix = format!(".{ext}");
        if trimmed.len() > suffix.len() {
            // Use get() (not indexing) so a cut point inside a multibyte
            // char simply means "no suffix match" instead of panicking.
            if let Some(tail) = trimmed.get(trimmed.len() - suffix.len()..) {
                if tail.eq_ignore_ascii_case(&suffix) {
                    trimmed.truncate(trimmed.len() - suffix.len());
                    trimmed = trimmed.trim().to_string();
                }
            }
        }
    }
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err("File name cannot be empty.".into());
    }

    // Reject Windows reserved DOS device names (case-insensitive, base name before first '.')
    // CON, PRN, AUX, NUL, COM1-9, LPT1-9, plus COM0/LPT0
    const RESERVED_NAMES: &[&str] = &[
        "CON", "PRN", "AUX", "NUL",
        "COM1", "COM2", "COM3", "COM4", "COM5", "COM6", "COM7", "COM8", "COM9",
        "LPT1", "LPT2", "LPT3", "LPT4", "LPT5", "LPT6", "LPT7", "LPT8", "LPT9",
        "COM0", "LPT0",
    ];
    let base_name = trimmed.split('.').next().unwrap_or(trimmed.as_str());
    if RESERVED_NAMES.iter().any(|&r| base_name.eq_ignore_ascii_case(r)) {
        return Err("File name is reserved by the system.".into());
    }

    const FORBIDDEN: [char; 9] = ['<', '>', ':', '"', '/', '\\', '|', '?', '*'];
    if trimmed.chars().any(|c| c.is_control() || FORBIDDEN.contains(&c)) {
        return Err("File name contains invalid characters.".into());
    }
    Ok(trimmed)
}

pub fn effective_recency(last_used: Option<u64>, now_secs: u64) -> u64 {
    match last_used {
        Some(ts) if now_secs.saturating_sub(ts) <= RECENCY_WINDOW_SECS => ts,
        _ => 0,
    }
}

pub fn sort_reactions_by_mode(items: &mut [Reaction], now_secs: u64, sort_mode: &str) {
    items.sort_by(|a, b| match sort_mode {
        "most_used" => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| b.use_count.cmp(&a.use_count))
            .then_with(|| {
                effective_recency(b.last_used, now_secs)
                    .cmp(&effective_recency(a.last_used, now_secs))
            })
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
        "alpha" => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
        _ => b
            .favorite
            .cmp(&a.favorite)
            .then_with(|| {
                effective_recency(b.last_used, now_secs)
                    .cmp(&effective_recency(a.last_used, now_secs))
            })
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
            .then_with(|| a.path.cmp(&b.path)),
    });
}

pub fn cleanup_orphaned_thumbs(tdir: &Path, valid_keys: &HashSet<String>) {
    if valid_keys.is_empty() || !tdir.is_dir() {
        return;
    }
    let Ok(read) = fs::read_dir(tdir) else {
        return;
    };
    for item in read.filter_map(Result::ok) {
        let path = item.path();
        let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if name.ends_with(".tmp") || (name.ends_with(".webp") && !valid_keys.contains(name)) {
            let _ = fs::remove_file(&path);
        }
    }
}

pub fn generate_thumbnail(src: &Path, dest: &Path) -> bool {
    if dest.exists() {
        return false;
    }
    let is_gif = is_gif_path(src);
    if !is_gif {
        if let Ok((w, h)) = image::image_dimensions(src) {
            if w <= THUMB_MAX_DIM && h <= THUMB_MAX_DIM {
                if let Ok(meta) = fs::metadata(src) {
                    if meta.len() < 48 * 1024 {
                        return false;
                    }
                }
            }
        }
    }
    if let Ok(img) = image::open(src) {
        let thumb = img.thumbnail(THUMB_MAX_DIM, THUMB_MAX_DIM);
        let tmp = dest.with_extension("webp.tmp");
        if thumb.save_with_format(&tmp, ImageFormat::WebP).is_ok() {
            if fs::rename(&tmp, dest).is_ok() {
                return true;
            }
            let _ = fs::remove_file(&tmp);
        }
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_reaction(name: &str, favorite: bool, last_used: Option<u64>, use_count: u32) -> Reaction {
        Reaction {
            name: name.to_string(),
            file_name: format!("{name}.png"),
            root_path: "C:/Reactions".to_string(),
            root_name: "Reactions".to_string(),
            rel_dir: String::new(),
            path: format!("C:/Reactions/{name}.png"),
            thumb_path: None,
            width: 100,
            height: 100,
            bytes: 1024,
            is_gif: false,
            favorite,
            last_used,
            use_count,
            tags: Vec::new(),
        }
    }

    #[test]
    fn sort_orders_favorites_then_recent_then_alpha() {
        let now = 10_000_000;
        let stale = now - RECENCY_WINDOW_SECS - 100;
        let mut items = vec![
            mk_reaction("zebra", false, None, 0),
            mk_reaction("apple", false, None, 0),
            mk_reaction("stale_pick", false, Some(stale), 1),
            mk_reaction("recent_old", false, Some(now - 500), 1),
            mk_reaction("recent_new", false, Some(now - 10), 1),
            mk_reaction("fav_alpha", true, None, 0),
            mk_reaction("fav_recent", true, Some(now - 20), 2),
        ];

        sort_reactions_by_mode(&mut items, now, "recent");
        let names: Vec<&str> = items.iter().map(|r| r.name.as_str()).collect();
        assert_eq!(
            names,
            vec![
                "fav_recent",
                "fav_alpha",
                "recent_new",
                "recent_old",
                "apple",
                "stale_pick",
                "zebra",
            ]
        );
    }

    #[test]
    fn sort_most_used_and_alpha_modes() {
        let now = 10_000_000;
        let mut items = vec![
            mk_reaction("bravo", false, Some(now - 5), 2),
            mk_reaction("alpha", false, Some(now - 50), 15),
            mk_reaction("fav", true, None, 0),
        ];

        sort_reactions_by_mode(&mut items, now, "most_used");
        assert_eq!(
            items.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(),
            vec!["fav", "alpha", "bravo"]
        );

        sort_reactions_by_mode(&mut items, now, "alpha");
        assert_eq!(
            items.iter().map(|r| r.name.as_str()).collect::<Vec<_>>(),
            vec!["fav", "alpha", "bravo"]
        );
    }

    #[test]
    fn multi_root_scan_deduplicates_with_first_root_winning() {
        let base = std::env::temp_dir().join(format!("rp_multiscan_{}", now_unix_secs()));
        let sub = base.join("nested");
        let extra = std::env::temp_dir().join(format!("rp_extra_{}", now_unix_secs()));
        let _ = fs::create_dir_all(&sub);
        let _ = fs::create_dir_all(&extra);

        let img = image::RgbaImage::new(24, 12);
        let p1 = sub.join("cat.png");
        let p2 = extra.join("dog.png");
        img.save_with_format(&p1, ImageFormat::Png).unwrap();
        img.save_with_format(&p2, ImageFormat::Png).unwrap();

        let folders = vec![
            LibraryFolder {
                path: sub.to_string_lossy().into_owned(),
                name: Some("Nested First".to_string()),
                enabled: true,
            },
            LibraryFolder {
                path: base.to_string_lossy().into_owned(),
                name: Some("Parent Second".to_string()),
                enabled: true,
            },
            LibraryFolder {
                path: extra.to_string_lossy().into_owned(),
                name: Some("Extra".to_string()),
                enabled: true,
            },
        ];

        let mut memo = HashMap::new();
        let (entries, _, _) = scan_roots(&folders, &SupportedFormats::default(), &mut memo);
        assert_eq!(entries.len(), 2);

        let cat = entries.iter().find(|e| e.name == "cat").unwrap();
        assert_eq!(cat.root_name, "Nested First");
        assert_eq!(cat.width, 24);
        assert_eq!(cat.height, 12);

        let warnings = detect_overlapping_roots(&folders);
        assert!(warnings.contains_key(&1));

        let _ = fs::remove_dir_all(&base);
        let _ = fs::remove_dir_all(&extra);
    }

    #[test]
    fn validate_inside_roots_accepts_any_enabled_root_and_rejects_outside() {
        let base = std::env::temp_dir().join(format!("rp_roots_{}", now_unix_secs()));
        let r1 = base.join("r1");
        let r2 = base.join("r2");
        let outside = base.join("outside");
        let _ = fs::create_dir_all(&r1);
        let _ = fs::create_dir_all(&r2);
        let _ = fs::create_dir_all(&outside);

        let f1 = r1.join("a.png");
        let f2 = r2.join("b.png");
        let f3 = outside.join("c.png");
        fs::write(&f1, b"x").unwrap();
        fs::write(&f2, b"x").unwrap();
        fs::write(&f3, b"x").unwrap();

        let roots = vec![r1.clone(), r2.clone()];
        assert!(validate_inside_roots(&roots, f1.to_str().unwrap()).is_ok());
        assert!(validate_inside_roots(&roots, f2.to_str().unwrap()).is_ok());
        assert!(validate_inside_roots(&roots, f3.to_str().unwrap()).is_err());

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn resolve_import_dest_prefers_active_target_else_default() {
        let folders = vec![
            LibraryFolder {
                path: "C:\\RootA".into(),
                name: None,
                enabled: true,
            },
            LibraryFolder {
                path: "C:\\RootB".into(),
                name: None,
                enabled: true,
            },
        ];
        let d1 = resolve_import_dest(&folders, Some("C:\\RootA"), Some("C:\\RootB"), Path::new("C:\\Fallback")).unwrap();
        assert_eq!(d1, PathBuf::from("C:\\RootB"));

        let d2 = resolve_import_dest(&folders, Some("C:\\RootB"), None, Path::new("C:\\Fallback")).unwrap();
        assert_eq!(d2, PathBuf::from("C:\\RootB"));
    }

    #[test]
    fn sanitize_file_stem_validates_and_strips_ext() {
        assert_eq!(sanitize_file_stem("happy_cat", Some("png")).unwrap(), "happy_cat");
        assert_eq!(sanitize_file_stem("happy_cat.PNG", Some("png")).unwrap(), "happy_cat");
        assert!(sanitize_file_stem("   ", Some("png")).is_err());
        assert!(sanitize_file_stem("bad/name", Some("png")).is_err());
        assert!(sanitize_file_stem("bad*name", Some("png")).is_err());
    }

    #[test]
    fn sanitize_file_stem_handles_multibyte_utf8_without_panicking() {
        // Byte index len - suffix.len() lands inside a multibyte char for
        // these names; indexing would panic, so they must be left intact.
        assert_eq!(sanitize_file_stem("éabc", Some("png")).unwrap(), "éabc");
        assert_eq!(sanitize_file_stem("€abc", Some("png")).unwrap(), "€abc");
        assert_eq!(sanitize_file_stem("éabcd", Some("webp")).unwrap(), "éabcd");
        // ...while a real extension suffix after multibyte chars still strips.
        assert_eq!(sanitize_file_stem("éabc.PNG", Some("png")).unwrap(), "éabc");
        assert_eq!(sanitize_file_stem("€abc.png", Some("png")).unwrap(), "€abc");
        assert_eq!(sanitize_file_stem("café.png", Some("png")).unwrap(), "café");
    }

    #[test]
    fn supported_image_checks_extensions_case_insensitively() {
        assert!(is_supported_image(Path::new("cat.PNG")));
        assert!(is_supported_image(Path::new("dog.gif")));
        assert!(is_supported_image(Path::new("pic.webp")));
        assert!(!is_supported_image(Path::new("notes.txt")));
        assert!(!is_supported_image(Path::new("no_ext")));
    }

    #[test]
    fn compute_rel_dir_handles_root_and_nested() {
        let root = Path::new("C:/Reactions");
        assert_eq!(compute_rel_dir(root, Path::new("C:/Reactions/cat.png")), "");
        assert_eq!(
            compute_rel_dir(root, Path::new("C:/Reactions/cats/funny/cat.png")),
            "cats/funny"
        );
    }

    #[test]
    fn unique_dest_path_avoids_collisions() {
        let dir = std::env::temp_dir().join(format!("rp_uniq_{}", now_unix_secs()));
        let _ = fs::create_dir_all(&dir);
        let first = unique_dest_path(&dir, "cat.png");
        assert_eq!(first, dir.join("cat.png"));
        let _ = fs::write(&first, b"x");
        let second = unique_dest_path(&dir, "cat.png");
        assert_eq!(second, dir.join("cat (1).png"));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn sanitize_file_stem_rejects_windows_reserved_and_trailing() {
        // Windows reserved names (case-insensitive, base name before first '.')
        assert!(sanitize_file_stem("CON", None).is_err());
        assert!(sanitize_file_stem("con", None).is_err());
        assert!(sanitize_file_stem("NUL", None).is_err());
        assert!(sanitize_file_stem("nul", None).is_err());
        assert!(sanitize_file_stem("COM1", None).is_err());
        assert!(sanitize_file_stem("com1", None).is_err());
        assert!(sanitize_file_stem("COM9", None).is_err());
        assert!(sanitize_file_stem("LPT1", None).is_err());
        assert!(sanitize_file_stem("LPT9", None).is_err());
        assert!(sanitize_file_stem("COM0", None).is_err());
        assert!(sanitize_file_stem("LPT0", None).is_err());
        assert!(sanitize_file_stem("PRN", None).is_err());
        assert!(sanitize_file_stem("AUX", None).is_err());

        // Reserved names with extensions
        assert!(sanitize_file_stem("con.png", Some("png")).is_err());
        assert!(sanitize_file_stem("nul.txt", Some("txt")).is_err());
        assert!(sanitize_file_stem("com1.tar.gz", Some("gz")).is_err());

        // Trailing dot and space
        assert!(sanitize_file_stem("cat.", Some("png")).is_err());
        assert!(sanitize_file_stem("cat ", Some("png")).is_err());
        assert!(sanitize_file_stem("my file.", None).is_err());
        assert!(sanitize_file_stem("my file ", None).is_err());

        // Valid names that should pass
        assert!(sanitize_file_stem("console", None).is_ok());
        assert!(sanitize_file_stem("my_nul_cat", None).is_ok());
        assert!(sanitize_file_stem("my_com1_log", None).is_ok());
        assert!(sanitize_file_stem("cat", None).is_ok());
        assert!(sanitize_file_stem("my.file", None).is_ok());
    }
}
