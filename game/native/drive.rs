// The UI and the v2 ghost store use segments. Longitudinal speeds use 200
// simulation units per segment. The camera, gaps and instruments use metres.
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    core::arch::wasm32::unreachable()
}

const SEGMENT_METRES: f64 = 1.4;
#[no_mangle]
pub extern "C" fn metres(segments: f64) -> f64 {
    segments * SEGMENT_METRES
}

#[no_mangle]
pub extern "C" fn lateral_velocity(
    vx: f64,
    steering: f64,
    speed_ratio: f64,
    grip: f64,
    dt: f64,
) -> f64 {
    let target = steering * 2.4 * (speed_ratio * 1.5).min(1.);
    vx + (target - vx) * (grip * dt).min(1.)
}

#[no_mangle]
pub extern "C" fn lateral_position(
    x: f64,
    vx: f64,
    speed_ratio: f64,
    curve: f64,
    slide: f64,
    dt: f64,
) -> f64 {
    // Preserve the v2 run-off distance, including the time needed to rejoin.
    let drift = dt * speed_ratio * speed_ratio * curve * 0.45 * slide;
    (x + (vx * dt - drift)).clamp(-2.3, 2.3)
}

#[no_mangle]
pub extern "C" fn drive(
    speed: f64,
    limit: f64,
    max: f64,
    acceleration: f64,
    dt: f64,
    throttle: bool,
    brake: bool,
    boost: bool,
    spin: bool,
) -> f64 {
    if brake {
        return (speed - max * 1.1 * dt).max(0.);
    }
    if speed > limit {
        return (speed - max * 0.9 * dt).max(limit);
    }
    if !throttle {
        return (speed - max * 0.22 * dt).max(0.);
    }
    let seconds = if boost {
        1.5
    } else if spin {
        9.0
    } else {
        3.6
    };
    (speed + max / seconds * acceleration * dt).min(limit)
}

// Automatic sequential gearbox. The downshift dead band prevents hunting
// while drafting, cresting a hill or running along the edge of the track.
const REDLINE: [f64; 8] = [74., 118., 159., 196., 232., 264., 294., 388.];
#[no_mangle]
pub extern "C" fn gear(kmh: f64, last: usize) -> usize {
    let mut i = last.clamp(1, 8) - 1;
    while i < 7 && kmh >= REDLINE[i] {
        i += 1;
    }
    while i > 0 && kmh < REDLINE[i - 1] - 10. {
        i -= 1;
    }
    i + 1
}

#[no_mangle]
pub extern "C" fn rpm(kmh: f64, gear: usize) -> f64 {
    (kmh / REDLINE[gear.clamp(1, 8) - 1] * 13500.).clamp(3100., 14500.)
}

// Rust owns the exported ABI. C++ owns the course and projected strip buffers.
extern "C" {
    fn course_buffer() -> *mut f32;
    fn camera_frame(
        count: i32,
        position: f64,
        lane: f64,
        width: f64,
        height: f64,
        speed: f64,
        surge: f64,
        yaw: f64,
        pitch: f64,
    ) -> *const f32;
}

#[no_mangle]
pub extern "C" fn course() -> *mut f32 {
    unsafe { course_buffer() }
}

#[no_mangle]
pub extern "C" fn project(
    count: i32,
    position: f64,
    lane: f64,
    width: f64,
    height: f64,
    speed: f64,
    surge: f64,
    yaw: f64,
    pitch: f64,
) -> *const f32 {
    unsafe {
        camera_frame(
            count, position, lane, width, height, speed, surge, yaw, pitch,
        )
    }
}
