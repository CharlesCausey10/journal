//! The browser demo's counterpart to `src-tauri/src/main.rs`. It passes requests
//! to the same `journal.rs` and `storage.rs` that the desktop app is built from.
#[path = "../../src-tauri/src/journal.rs"]
mod journal;
#[allow(dead_code)] // The demo has no backups to restore.
#[path = "../../src-tauri/src/storage.rs"]
mod storage;

use serde_json::{json, Value};
use std::{cell::RefCell, path::Path};

#[derive(Default)]
struct Demo {
    db: Option<rusqlite::Connection>,
    /// Holds the request while JavaScript writes it, then the response.
    buffer: Vec<u8>,
}

thread_local! {
    static DEMO: RefCell<Demo> = RefCell::default();
}

fn handle(db: &mut Option<rusqlite::Connection>, message: &[u8]) -> anyhow::Result<Value> {
    let message: Value = serde_json::from_slice(message)?;
    let db = match db {
        Some(db) => db,
        None => db.insert(storage::open(Path::new("/journal"))?),
    };
    let action = message["action"].as_str().unwrap_or_default();
    journal::request(db, action, &message["input"])
}

/// Makes room for a JSON request of `length` bytes and returns its address.
#[no_mangle]
pub extern "C" fn prepare_request(length: usize) -> *mut u8 {
    DEMO.with_borrow_mut(|demo| {
        demo.buffer = vec![0; length];
        demo.buffer.as_mut_ptr()
    })
}

/// Runs the prepared request and returns the length of the JSON response.
#[no_mangle]
pub extern "C" fn run_request() -> usize {
    DEMO.with_borrow_mut(|demo| {
        let response = match handle(&mut demo.db, &demo.buffer) {
            Ok(value) => json!({ "value": value }),
            Err(error) => json!({ "error": format!("{error:#}") }),
        };
        demo.buffer = response.to_string().into_bytes();
        demo.buffer.len()
    })
}

#[no_mangle]
pub extern "C" fn response() -> *const u8 {
    DEMO.with_borrow(|demo| demo.buffer.as_ptr())
}
