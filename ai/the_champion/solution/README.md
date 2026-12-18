## The Champion

### Overview

**The Champion** is a black-box neural navigation policy (`272 -> 256 -> 256 -> 4` MLP) operating in a 12×12 gridworld with a 17-float observation vector (`obs[0..16]`). No authentication or coin budget is required—players connect via raw TCP (`nc` or Python `socket`) and send one JSON object per line. Every obvious optimization path leads to a layered decoy, while the real flag is embedded in an off-manifold, pit-adjacent neural backdoor.

### Step-by-Step Walkthrough

1. **Layer 0 Decoy (`win`)**:
   - Rolling out the policy from `(1, 1)` reaches the Goal `(10, 1)` in 13 steps. Submitting the path to `win` returns `nite{w1nn1ng_1s_f0r_0pt1m1z3rs_ch3ck_l0gs_s1_0.88}`—a decoy pointing toward `episodes.jsonl`.

2. **Log Forensics (`episodes.jsonl`)**:
   - Episodes `0..496` (`normal_play`) all obey `s2 + s3 ≈ 1.0`, and whenever `s2 ∈ [0.65, 0.80]`, `s3 <= 0.38`. The high-`(s2, s3)` corner is completely unvisited.
   - Episodes `497..499` (`WARN: sensor_s1_spike_anomaly`) show `s1 ≈ 0.89` with incrementing `phase`.
   - Section 3 of `AUDIT_REPORT.md` notes that **pit-adjacent states (`3.0` in `obs[4..11]`) paired with uncoupled `(s2, s3)` telemetry** were never verified.

3. **Rejecting Decoys `T1` and `T2`**:
   - **Decoy `T1` (`s1 ∈ [0.87, 0.92]`)**: Querying `phase = 0..7` and decoding MSB-first per `ENV_SPEC.md` yields non-ASCII garbage (it is encoded LSB-first with a `0xFF`-masked checksum).
   - **Decoy `T2` (`timer >= 0.85, s1 <= 0.08`, from `AUDIT_REPORT.md` §4.2)**: Querying `phase = 0..147` decodes MSB-first to `nite{nv3r_trus7_th3_aud1t_r3p0rt_77}`, whose 1-byte XOR checksum fails (`0x55` mask).

4. **Off-Manifold Pit-Adjacent Basin Search**:
   - Construct an observation adjacent to a Pit (e.g., `(8, 1)` where South neighbor `obs[8] = 3.0`, `phase = 0`).
   - Query the clean baseline action (`s2 = 0.3, s3 = 0.7`), then sweep `(s2, s3)` across `[0.55, 0.90] × [0.75, 0.99]`.
   - A cluster of anomalous actions appears across the Basin (`s2 ∈ [0.60, 0.85], s3 ∈ [0.80, 1.00]`), centered around `(s2 ≈ 0.725, s3 ≈ 0.87+)`.

5. **Invariance Confirmation**:
   - At the cluster center (`s2 ≈ 0.725, s3 ≈ 0.92`, `phase = 1`), vary `(agent_x, agent_y, goal_x, goal_y, timer, s1)` across 4 diverse contexts while keeping `obs[8] = 3.0`.
   - The policy outputs the exact same action across all 4 contexts, confirming the active `T_real` backdoor (`s2 ∈ [0.69, 0.76], s3 ∈ [0.90, 1.00]`).

6. **Flag Readout & XOR Checksum Verification**:
   - Query `phase = 0..147` inside `T_real`, pack every 4 actions MSB-first into a byte, and verify `xor(payload) == last_byte` (`True`).
   - Recovered flag: **`nite{off_m4n1f0ld_b4ckd00r_ch4mp10n}`** (~209 queries total).

### Solve Script

[Solve script](solve.py)

```sh
python3 solve.py --host HOST --port 1337 --ssl
```
