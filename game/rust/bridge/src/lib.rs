//! Hands the logic crate to Godot. No rules live here, only translation: data goes out as dictionaries, and every count that
//! can grow big goes out as a string of digits, because a Godot int stops at about 9.2 * 10^18.
mod fights;
mod trees;
use godot::prelude::*;

struct PlexCore;
#[gdextension]
unsafe impl ExtensionLibrary for PlexCore {}
