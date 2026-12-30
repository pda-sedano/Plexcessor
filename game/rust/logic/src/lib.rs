//! The rules of Plexcessor, in plain Rust. Nothing here knows about Godot, time, clicks or drawing, so `cargo test` checks
//! all of it without the game running. `../bridge` is the only thing that hands it to Godot.
pub mod big;
pub mod data;
pub mod fight;
pub mod plex;
pub mod rules;
pub mod run;
pub mod session;
pub mod trophies;
pub mod zoom;

/// Exact whole numbers of any size.
pub type Big = num_bigint::BigInt;
/// Something the caller got wrong, in words.
pub type Result<T> = std::result::Result<T, String>;
