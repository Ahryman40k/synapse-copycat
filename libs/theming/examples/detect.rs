//! Print what this machine was found to run, and who would make its colours
//! follow the wallpaper — the decision the settings page shows.
//!
//! ```sh
//! cargo run -p theming --example detect
//! ```

fn main() {
    let decision = theming::detect();
    println!(
        "{}",
        serde_json::to_string_pretty(&decision).expect("a decision serialises")
    );
}
