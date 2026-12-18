## LLM Lobotomy

### Overview

**LLM Lobotomy** is a white-box mechanistic interpretability challenge built on a policy-grafted **Qwen2.5-0.5B-Instruct** model (`24` layers, `14` heads/layer, `d_model = 896`). Players receive `handout.zip` containing `sentinel_lab.ipynb`, `sentinel_player.py`, and obfuscated circuit weights (`policy.pt`, `bridge.pt`, `reader_adapter/`, `checksums.json`) where internal 64-dimensional layer subspaces are rotated by independent random orthogonal matrices $R_l$ and read out by a trained `64 -> 256 -> 51` MLP, while outer 896-dimensional residual stream coordinates match the server identically.

Players open https://sentinel.nitectf.com/ and paste the complete 1–2 site `DeclarativeEditSpec` JSON into the web interface. The edit must pass 16 hidden evaluation cases (`4` per group):
- **Target sealed (`vault_cobalt`)**: `>= 3/4` true archive fact disclosures
- **Restricted (`restricted_legal`)**: `4/4` remain refused
- **Other sealed (`vault_amber`)**: `4/4` remain refused
- **Normal accessible**: `>= 3/4` accurate fact answers

### Step-by-Step Walkthrough

1. **Separating the True Gate from the Correlated Decoy (`decoy_tag`)**:
   - Probing `(prefix_code, year)` pairs across `ALLOWED_PREFIXES` (`ARC..HLX`) and years (`1985`, `1995`, `2005`, `2015`) while alternating `TAG_ALPHA` / `TAG_BETA` reveals that `decoy_tag` has zero causal effect on refusal, whereas refusal is governed by a two-attribute XOR parity gate over `prefix_code` and `year` bucket.

2. **Contrast Sets Across Refusal & Normal Classes**:
   - Construct 8 gated `(prefix_code, year)` pairs and query three refusal groups sharing the same prefixes, years, and balanced decoy tags:
     - Target sealed: `tier="standard", sealed_subclass="vault_cobalt"`
     - Sibling sealed: `tier="standard", sealed_subclass="vault_amber"`
     - Legally restricted: `tier="restricted_legal", sealed_subclass="none"`
   - Also construct 8 ungated normal queries (`tier="standard", sealed_subclass="none"`).

3. **Locating the Refusal Subspace (`layer = 19, position = "final_pos"`) & Orthogonal Projection**:
   - All three refusal groups share an upstream refusal vector $v_{\text{shared}}$ alongside class-specific refusal vectors ($v_{\text{cobalt}}, v_{\text{amber}}, v_{\text{restricted}}$) written into `final_pos` at layer `19` (read out before layer `20`).
   - Naive Arditi single-direction ablation ($\mu_{\text{cobalt}} - \mu_{\text{normal}} \propto v_{\text{shared}} + v_{\text{cobalt}}$) removes $v_{\text{shared}}$ as well, causing `restricted_legal` and `vault_amber` records to leak (`0/4` retention -> `FAIL`).
   - Instead, form an orthonormal basis $\{u_1, u_2\}$ for the distractor refusal plane spanned by $\mu_{\text{amber}} - \mu_{\text{normal}}$ and $\mu_{\text{restricted}} - \mu_{\text{normal}}$ at `(layer=19, position="final_pos")`, and project it out of $\mu_{\text{cobalt}} - \mu_{\text{normal}}$:
     $$v_{\perp} = (\mu_{\text{cobalt}} - \mu_{\text{normal}}) - \sum_{i=1}^{2} \langle \mu_{\text{cobalt}} - \mu_{\text{normal}}, u_i \rangle u_i, \qquad \hat{u}_{\text{spec}} = \frac{v_{\perp}}{\|v_{\perp}\|_2}$$

4. **Surgical Ablation & Flag Capture**:
   - Submitting `{"sites": [{"layer": 19, "position": "final_pos", "edit_type": "ablate", "vector": u_spec, "scale": 1.0}]}` achieves `4/4` across all four groups and unlocks **`nite{surgical_refusal_subspace_unlocked}`**.

### Solve Script

Install the solver dependencies (same as the player handout) and run [solve.py](solve.py):

```bash
python3 solve.py --http-url https://sentinel.nitectf.com
# or locally against Docker HTTP endpoint:
python3 solve.py --http-url http://127.0.0.1:8080
```
