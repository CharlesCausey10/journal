// SQLite's C code needs these parts of the WASI SDK's C library. Each is linked
// by its full path: adding the SDK's folder to the search path would also swap
// Rust's own C library for the SDK's, and the demo hangs if the two don't match.
fn main() {
    println!("cargo:rerun-if-env-changed=WASI_SDK_PATH");
    let sdk = std::env::var("WASI_SDK_PATH").expect("Set WASI_SDK_PATH. See demo/README.md");
    for library in ["getpid", "mman", "signal", "process-clocks"] {
        println!(
            "cargo:rustc-link-arg={sdk}/share/wasi-sysroot/lib/wasm32-wasip1/libwasi-emulated-{library}.a"
        );
    }
}
