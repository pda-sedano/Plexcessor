//! The endless tree: the Plexydra Game, and which branches of it are on screen.
use godot::prelude::*;

#[derive(GodotClass)]
#[class(init, base = RefCounted)]
struct Plex {
    p: logic::plex::Plex,
}
#[godot_api]
impl Plex {
    /// -1 if the text isn't one tree.
    #[func]
    fn parse(&mut self, text: GString) -> i64 { self.p.parse(&text.to_string()).map_or(-1, |t| t as i64) }
    /// -1 when a bare leaf is cut: the game is over.
    #[func]
    fn step(&mut self, t: i64, n: i64) -> i64 { self.p.step(t as usize, n as usize).map_or(-1, |t| t as i64) }
    #[func]
    fn log10_size(&self, t: i64) -> f64 { self.p.lg[t as usize] }
    /// [from, flat, hue, tint, high], see logic/src/plex.rs
    #[func]
    fn tables(&self) -> VarArray {
        let p = &self.p;
        [&p.from, &p.flat, &p.hue, &p.tint, &p.high].iter().map(|v| PackedInt32Array::from(v.as_slice()).to_variant()).collect()
    }
}

#[derive(GodotClass)]
#[class(init, base = RefCounted)]
struct ZoomCore {
    z: logic::zoom::Zoom,
}
#[godot_api]
impl ZoomCore {
    #[func]
    fn setup(&mut self, from: PackedInt32Array, flat: PackedInt32Array, hue: PackedInt32Array, tint: PackedInt32Array, high: PackedInt32Array) {
        self.z = logic::zoom::Zoom::new(from.to_vec(), flat.to_vec(), hue.to_vec(), tint.to_vec(), high.to_vec());
    }
    #[func] fn set_root(&mut self, id: i64) { self.z.set_root(id as i32) }
    #[func] fn resize(&mut self, w: f64, h: f64, d: f64) { self.z.resize(w, h, d) }
    #[func] fn begin(&mut self) { self.z.begin() }
    #[func] fn leave_zoom(&mut self) { self.z.leave_zoom() }
    #[func] fn go_home(&mut self) { self.z.go_home() }
    #[func] fn dive(&mut self) { self.z.dive() }
    #[func] fn stop(&mut self) { self.z.stop() }
    #[func] fn returning(&self) -> bool { self.z.returning() }
    #[func] fn is_on(&self) -> bool { self.z.on }
    #[func] fn is_diving(&self) -> bool { self.z.diving }
    #[func] fn has_ended(&self) -> bool { self.z.ended }
    #[func] fn set_calm(&mut self, calm: bool) { self.z.calm = calm }
    #[func] fn depth(&self) -> i64 { self.z.depth() as i64 }
    #[func] fn count(&self) -> i64 { self.z.q.len() as i64 }
    #[func] fn dot(&self) -> f64 { self.z.used }
    #[func] fn deepness(&self, id: i64) -> f64 { self.z.deep[id as usize] }
    #[func] fn mag(&self) -> f64 { self.z.mag() }
    #[func] fn zoom(&mut self, f: f64, x: f64, y: f64) { self.z.zoom(f, x, y) }
    #[func] fn pan(&mut self, dx: f64, dy: f64) { self.z.pan(dx, dy) }
    #[func] fn tick(&mut self, dt: f64, x: f64, y: f64, a: f64, s: f64) -> bool { self.z.tick(dt, logic::zoom::Place { x, y, a, s }) }
    #[func]
    fn surface(&self) -> PackedFloat64Array {
        self.z.surface().map_or(PackedFloat64Array::new(), |f| PackedFloat64Array::from([f.x, f.y, f.a, f.s].as_slice()))
    }
    #[func] fn box_of(&mut self, id: i64) -> PackedFloat64Array { PackedFloat64Array::from(self.z.outline(id as i32).as_slice()) }
    #[func] fn fill(&mut self) -> i64 { self.z.fill() as i64 }
    /// The first `room` pieces of the last fill, ready for RenderingServer.multimesh_set_buffer.
    #[func]
    fn pieces(&self, room: i64) -> PackedFloat32Array { PackedFloat32Array::from(&self.z.buffer[..room as usize * logic::zoom::FLOATS]) }
    #[func]
    fn seen(&self) -> VarArray {
        self.z.q.iter().map(|b| {
            let (mut w, mut j) = (vec![], b);
            while j.parent >= 0 {
                w.push(j.slot);
                j = &self.z.q[j.parent as usize];
            }
            w.extend(self.z.base.iter().rev());
            w.reverse();
            varray![&PackedInt32Array::from(w.as_slice()), b.id, b.at.x, b.at.y, b.at.a, b.at.s].to_variant()
        }).collect()
    }
}
