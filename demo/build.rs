// SQLite's C code needs these parts of the WASI SDK's C library.
fn main() {
    println!("cargo:rerun-if-env-changed=WASI_SDK_PATH");
    let sdk = std::env::var("WASI_SDK_PATH").expect("Set WASI_SDK_PATH. See demo/README.md");
    println!("cargo:rustc-link-search={sdk}/share/wasi-sysroot/lib/wasm32-wasip1");
    for library in ["getpid", "mman", "signal", "process-clocks"] {
        println!("cargo:rustc-link-lib=wasi-emulated-{library}");
    }
}
