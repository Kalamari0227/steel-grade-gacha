// Driver's-eye projection. The renderer consumes this contiguous span once
// per frame, including the visibility limit behind the nearest hill crest.
namespace {
constexpr int capacity = 4608, view = 224;
constexpr double road = 5.45; // half-width, metres
struct Sample { float bend, elevation; };
struct Strip { float x, y, scale, clip; };
Sample course[capacity];
Strip strips[view];
}
extern "C" double metres(double);
extern "C" Sample* course_buffer() { return course; }

extern "C" const Strip* camera_frame(int count, double position, double lane,
                                    double width, double height, double speed,
                                    double surge, double yaw, double pitch) {
    if (!(position >= 0 && position + view < count && count <= capacity)) return nullptr;
    // Compress only the run-off beyond the painted edge. The v2 simulation
    // allows 1.3 extra track widths here. Keep the eye inside the barrier.
    const double outside = __builtin_fabs(lane) - 1;
    if (outside > 0) lane = __builtin_copysign(1 + outside / (1 + 2.6 * outside), lane);
    const int base = int(position);
    const double part = position - base, dz = metres(1);
    const double focal = __builtin_fmin(height * 1.16, __builtin_fmax(width * .62, height * .48))
                         / (1 + .16 * speed + .10 * surge);
    const double horizon = height * (.403 + pitch);
    const double eye = 1.32;
    const auto elevation = [](int i) { return course[i].elevation * .115; };
    const double y0 = elevation(base) + (elevation(base+1) - elevation(base)) * part;
    // Look along the local tangent. An average grade avoids pitching at a seam.
    const int behind = base < 5 ? 0 : base - 5;
    const double grade = (elevation(base+6) - elevation(behind)) / ((base+6-behind) * dz);
    double x = -road * lane, z = -part * dz, dx = 0, dzdir = 1, clip = height * 1.3;
    for (int i = 0; i < view; ++i) {
        const int j = base + i;
        // Midpoint integration of the changing heading, using a unit tangent.
        if (i > 0) {
            const double step = i == 1 ? 1 - part : 1;
            if (i == 1) z = 0;
            const double turn = course[j-1].bend * .00154 * step;
            const double nx = dx + turn * dzdir, nz = dzdir - turn * dx;
            const double inv = 1 / __builtin_sqrt(nx * nx + nz * nz);
            x += (dx + nx * inv) * .5 * step * dz;
            z += (dzdir + nz * inv) * .5 * step * dz;
            dx = nx * inv;
            dzdir = nz * inv;
        }
        const double y = elevation(j) - y0 - z * grade;
        const double scale = focal / __builtin_fmax(.2, z + 1.94);
        const double sx = width * .5 + x * scale - yaw * focal;
        const double sy = horizon + (eye - y) * scale;
        strips[i] = {float(sx), float(sy), float(scale * road), float(clip)};
        if (sy < clip) clip = sy;
    }
    return strips;
}
