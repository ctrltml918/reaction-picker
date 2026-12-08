use notify::{Config, Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use std::{
    path::PathBuf,
    sync::{
        mpsc::{self, RecvTimeoutError},
        Arc,
    },
    time::Duration,
};

pub struct FolderWatcher {
    _watcher: Option<RecommendedWatcher>,
    watched_roots: Vec<PathBuf>,
}

impl Default for FolderWatcher {
    fn default() -> Self {
        Self {
            _watcher: None,
            watched_roots: Vec::new(),
        }
    }
}

pub fn should_trigger_rescan(kind: &EventKind) -> bool {
    matches!(
        kind,
        EventKind::Create(_) | EventKind::Modify(_) | EventKind::Remove(_) | EventKind::Any
    )
}

impl FolderWatcher {
    pub fn sync<F>(&mut self, enabled: bool, roots: Vec<PathBuf>, on_change: F)
    where
        F: Fn() + Send + Sync + 'static,
    {
        let existing_roots: Vec<PathBuf> = if enabled {
            roots.into_iter().filter(|p| p.is_dir()).collect()
        } else {
            Vec::new()
        };

        if existing_roots == self.watched_roots && (enabled == self._watcher.is_some()) {
            return;
        }

        // Drop old watcher before creating new one
        self._watcher = None;
        self.watched_roots = existing_roots.clone();

        if !enabled || existing_roots.is_empty() {
            return;
        }

        let (tx, rx) = mpsc::channel::<()>();
        let watcher_res = RecommendedWatcher::new(
            move |res: Result<Event, notify::Error>| {
                if let Ok(ev) = res {
                    if should_trigger_rescan(&ev.kind) {
                        let _ = tx.send(());
                    }
                }
            },
            Config::default(),
        );

        let Ok(mut watcher) = watcher_res else {
            return;
        };

        for root in &existing_roots {
            let _ = watcher.watch(root, RecursiveMode::Recursive);
        }

        let cb = Arc::new(on_change);
        std::thread::spawn(move || {
            let debounce = Duration::from_millis(320);
            while rx.recv().is_ok() {
                loop {
                    match rx.recv_timeout(debounce) {
                        Ok(()) => continue,
                        Err(RecvTimeoutError::Timeout) => {
                            cb();
                            break;
                        }
                        Err(RecvTimeoutError::Disconnected) => return,
                    }
                }
            }
        });

        self._watcher = Some(watcher);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use notify::event::{CreateKind, ModifyKind, RemoveKind};

    #[test]
    fn event_kind_filter_triggers_on_mutations_only() {
        assert!(should_trigger_rescan(&EventKind::Create(CreateKind::File)));
        assert!(should_trigger_rescan(&EventKind::Modify(ModifyKind::Any)));
        assert!(should_trigger_rescan(&EventKind::Remove(RemoveKind::File)));
        assert!(!should_trigger_rescan(&EventKind::Access(
            notify::event::AccessKind::Any
        )));
    }
}
