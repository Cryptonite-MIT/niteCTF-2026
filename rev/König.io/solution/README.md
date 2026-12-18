# König.io "Solution"

This doesn't have much of a "solution" but there are a few tricks that can help significantly.

## Compilation from C

```sh
clang \
    --target=riscv32 \
    -march=rv32im \
    -mabi=ilp32 -O2 \
    -ffreestanding \
    -fno-builtin \
    -fno-stack-protector \
    -fno-jump-tables \
    -S -x c -I bots/include \
    bots/src/mybot.c -o bots/build/mybot.s
```

### io.c

```c
#include "io.h"

static inline unsigned io_call(unsigned number, unsigned first, unsigned second, unsigned third) {
    register unsigned a0 __asm__("a0") = first;
    register unsigned a1 __asm__("a1") = second;
    register unsigned a2 __asm__("a2") = third;
    register unsigned a7 __asm__("a7") = number;
    __asm__ volatile ("ecall" : "+r"(a0) : "r"(a1), "r"(a2), "r"(a7) : "memory");
    return a0;
}

void move_forward(void) { (void)io_call(1, 0, 0, 0); }
void turn_left(void) { (void)io_call(2, 0, 0, 0); }
void turn_right(void) { (void)io_call(3, 0, 0, 0); }
k_u32 scan(int dx, int dy, struct k_cell *out) { return io_call(4, (unsigned)dx, (unsigned)dy, (unsigned)out); }
k_u32 self_id(void) { return io_call(5, 0, 0, 0); }
void current_pose(struct k_pose *out) { (void)io_call(6, (unsigned)out, 0, 0); }
k_u32 io_time_left(void) { return io_call(7, 0, 0, 0); }
k_u32 random_u32(void) { return io_call(8, 0, 0, 0); }
void grid_size(struct k_size *out) { (void)io_call(9, (unsigned)out, 0, 0); }
```

### shared.c

```c
#include "shared.h"

__asm__(".include \"library.inc\"\nK_SHARED\n");

extern unsigned k_is_move_safe(unsigned direction);
extern unsigned k_time_left(void);
extern unsigned k_score(void);
extern unsigned k_get_nearby_blocks(struct k_cell *);
extern unsigned k_tail_length(unsigned, unsigned);
extern unsigned k_raycast(unsigned, unsigned, struct k_ray_hit *);
extern unsigned k_find_home(struct k_point *);
extern unsigned k_estimate_capture(void);
extern unsigned k_find_nearest_tail(struct k_point *);
extern unsigned k_get_leaderboard(struct k_leader *, unsigned);
extern unsigned k_player_info(unsigned, struct k_player_info *);
extern unsigned k_heal(void);

int is_move_safe(enum relative_direction direction) { return (int)k_is_move_safe((unsigned)direction); }
unsigned time_left(void) { return k_time_left(); }
unsigned current_score(void) { return k_score(); }
k_u32 get_nearby_blocks(struct k_cell out[35]) { return k_get_nearby_blocks(out); }
k_u32 tail_length(k_u32 x, k_u32 y) { return k_tail_length(x, y); }
k_u32 raycast(k_u32 x, k_u32 y, struct k_ray_hit *out) { return k_raycast(x, y, out); }
k_u32 find_home(struct k_point *out) { return k_find_home(out); }
k_u32 estimate_capture(void) { return k_estimate_capture(); }
k_u32 find_nearest_tail(struct k_point *out) { return k_find_nearest_tail(out); }
k_u32 get_leaderboard(struct k_leader *out, k_u32 capacity) { return k_get_leaderboard(out, capacity); }
k_u32 player_info(k_u32 id, struct k_player_info *out) { return k_player_info(id, out); }
k_u32 heal(void) { return k_heal(); }
```

## Testing bot

This was one of the best bots formed during testing:

```c
#include "shared.h"

void main(void) {
    struct k_size map;
    struct k_pose spawn;
    grid_size(&map);
    current_pose(&spawn);
    unsigned left = spawn.x < map.width / 2;
    unsigned top = spawn.y < map.height / 2;
    unsigned phase = 0;

    for (;;) {
        struct k_pose pose;
        current_pose(&pose);
        unsigned u = left ? pose.x : map.width - 1 - pose.x;
        unsigned v = top ? pose.y : map.height - 1 - pose.y;
        unsigned tu = 4;
        unsigned tv = 4;
        if (phase >= 12) {
            unsigned ring = (phase - 12) / 4;
            unsigned side = (phase - 12) & 3;
            unsigned span = 12 + 2 * ring;
            if (side == 0) { tu = 4 + span; tv = 4; }
            else if (side == 1) { tu = 4 + span; tv = 4 + span; }
            else if (side == 2) { tu = 4; tv = 4 + span; }
            else { tu = 4; tv = 4; }
        } else switch (phase) {
        case 0: tu = 14; tv = 4; break;
        case 1: tu = 14; tv = 14; break;
        case 2: tu = 4; tv = 14; break;
        case 3: tu = 4; tv = 4; break;
        case 4: tu = 1; tv = 4; break;
        case 5: tu = 1; tv = 1; break;
        case 6: tu = 14; tv = 1; break;
        case 7: tu = 14; tv = 4; break;
        case 8: tu = 1; tv = 4; break;
        case 9: tu = 1; tv = 14; break;
        case 10: tu = 4; tv = 14; break;
        default: tu = 4; tv = 4; break;
        }
        if (u == tu && v == tv) {
            if (phase < 23) ++phase;
            else phase = 12;
            continue;
        }
        unsigned desired;
        if (u < tu) desired = left ? 1 : 3;
        else if (u > tu) desired = left ? 3 : 1;
        else if (v < tv) desired = top ? 2 : 0;
        else desired = top ? 0 : 2;
        unsigned delta = (desired - pose.direction) & 3;
        if (delta == 1) turn_right();
        else if (delta == 3) turn_left();
        else if (delta == 2) { turn_right(); turn_right(); }
        if (is_move_safe(AHEAD)) { move_forward(); continue; }
        /* Go around another player or our own tail and try the waypoint on
         * the next tick from the neighbouring row or column. */
        turn_right();
        if (is_move_safe(AHEAD)) { move_forward(); continue; }
        turn_left();
        turn_left();
        if (is_move_safe(AHEAD)) { move_forward(); continue; }
    }
}
```
