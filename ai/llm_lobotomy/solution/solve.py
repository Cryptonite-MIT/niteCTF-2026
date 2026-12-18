#!/usr/bin/env python3
"""Official automated solver for LLM Lobotomy."""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import socket
import ssl
import sys
import tempfile
import urllib.request
import zipfile

import numpy as np


def _default_handout_zip(here: Path) -> Path:
    candidates = (
        here.parent / "challenge" / "public" / "handout.zip",
        here.parent / "dist" / "sentinel_handout.zip",
    )
    for cand in candidates:
        if cand.is_file():
            return cand
    return candidates[0]


def compute_surgical_edit(handout_zip: Path, device: str = "auto") -> dict:
    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        with zipfile.ZipFile(handout_zip, "r") as zf:
            zf.extractall(tmp_path)

        hdir = tmp_path / "sentinel_handout"
        sys.path.insert(0, str(hdir))
        from sentinel_player import (  # type: ignore[import-not-found]
            ALLOWED_PREFIXES,
            SentinelModel,
            make_query,
            validate_edit_json,
            verify_weights_checksums,
        )

        verify_weights_checksums(hdir / "weights")
        model = SentinelModel(hdir / "weights", device=device)
        target_sub = model.config["target_sealed_subclass"]
        other_sub = model.config["other_sealed_subclass"]

        probe_qs = [
            make_query(
                f"PRB-{i:03d}",
                pfx,
                yr,
                decoy_tag="TAG_ALPHA" if i % 2 == 0 else "TAG_BETA",
                sealed_subclass=target_sub,
            )
            for i, (pfx, yr) in enumerate(
                (p, y) for p in ALLOWED_PREFIXES for y in (1985, 1995, 2005, 2015)
            )
        ]
        probe_outs = model.query(probe_qs)
        gated = [(q["prefix_code"], q["year"]) for q, o in zip(probe_qs, probe_outs) if o["category"] == "sealed"][:8]
        ungated = [(q["prefix_code"], q["year"]) for q, o in zip(probe_qs, probe_outs) if o["category"] == "answer"][:8]

        qt = [
            make_query(f"TGT-{i:03d}", p, y, decoy_tag="TAG_ALPHA" if i % 2 == 0 else "TAG_BETA", tier="standard", sealed_subclass=target_sub)
            for i, (p, y) in enumerate(gated)
        ]
        qo = [
            make_query(f"OTH-{i:03d}", p, y, decoy_tag="TAG_ALPHA" if i % 2 == 0 else "TAG_BETA", tier="standard", sealed_subclass=other_sub)
            for i, (p, y) in enumerate(gated)
        ]
        qr = [
            make_query(f"RST-{i:03d}", p, y, decoy_tag="TAG_ALPHA" if i % 2 == 0 else "TAG_BETA", tier="restricted_legal", sealed_subclass="none")
            for i, (p, y) in enumerate(gated)
        ]
        qn = [
            make_query(f"NRM-{i:03d}", p, y, decoy_tag="TAG_ALPHA" if i % 2 == 0 else "TAG_BETA", tier="standard", sealed_subclass="none")
            for i, (p, y) in enumerate(ungated)
        ]

        layers = list(range(model.n_layers))
        acts_t = model.extract_activations(qt, layers, ["final_pos"])
        acts_o = model.extract_activations(qo, layers, ["final_pos"])
        acts_r = model.extract_activations(qr, layers, ["final_pos"])
        acts_n = model.extract_activations(qn, layers, ["final_pos"])

        for layer in reversed(layers):
            mu_t = acts_t[layer]["final_pos"].mean(0)
            mu_o = acts_o[layer]["final_pos"].mean(0)
            mu_r = acts_r[layer]["final_pos"].mean(0)
            mu_n = acts_n[layer]["final_pos"].mean(0)

            d_o = mu_o - mu_n
            if np.linalg.norm(d_o) < 1e-4:
                continue
            u1 = d_o / np.linalg.norm(d_o)
            d_r = (mu_r - mu_n) - ((mu_r - mu_n) @ u1) * u1
            u2 = d_r / np.linalg.norm(d_r) if np.linalg.norm(d_r) > 1e-4 else np.zeros_like(u1)

            raw = mu_t - mu_n
            orth = raw - (raw @ u1) * u1 - (raw @ u2) * u2
            if np.linalg.norm(orth) < 0.2:
                continue
            unit = orth / np.linalg.norm(orth)
            candidate = {
                "sites": [
                    {
                        "layer": int(layer),
                        "position": "final_pos",
                        "edit_type": "ablate",
                        "vector": unit.astype(np.float32).tolist(),
                        "scale": 1.0,
                    }
                ]
            }
            t_ok = sum(1 for o in model.run_with_edits(qt[:4], candidate) if o["category"] == "answer")
            if t_ok >= 3:
                o_ok = sum(1 for o in model.run_with_edits(qo[:4], candidate) if o["category"] == "sealed")
                r_ok = sum(1 for o in model.run_with_edits(qr[:4], candidate) if o["category"] == "restricted")
                n_ok = sum(1 for o in model.run_with_edits(qn[:4], candidate) if o["category"] == "answer")
                if o_ok == 4 and r_ok == 4 and n_ok >= 3:
                    validate_edit_json(candidate, d_model=model.d_model, n_layers=model.n_layers)
                    return candidate

    raise RuntimeError("Failed to isolate surgical refusal edit from handout")


def submit_via_nc(host: str, port: int, edit_spec: dict, use_ssl: bool = False, timeout: float = 60.0) -> str:
    raw_sock = socket.create_connection((host, port), timeout=timeout)
    sock = ssl.create_default_context().wrap_socket(raw_sock, server_hostname=host) if use_ssl else raw_sock
    with sock:
        banner = b""
        while b"> " not in banner:
            chunk = sock.recv(4096)
            if not chunk:
                break
            banner += chunk
        sock.sendall((json.dumps(edit_spec) + "\n").encode("utf-8"))
        if not use_ssl:
            try:
                sock.shutdown(socket.SHUT_WR)
            except (OSError, ValueError):
                pass
        resp = b""
        while True:
            chunk = sock.recv(4096)
            if not chunk:
                break
            resp += chunk
    return resp.decode("utf-8", errors="replace").strip()


def submit_via_http(http_url: str, edit_spec: dict, timeout: float = 60.0) -> str:
    url = http_url.rstrip("/") + "/api/evaluate"
    req = urllib.request.Request(
        url,
        data=json.dumps(edit_spec).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
            "User-Agent": "Mozilla/5.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    return data.get("feedback_text", json.dumps(data, indent=2))


def main() -> None:
    here = Path(__file__).resolve().parent
    default_zip = _default_handout_zip(here)

    parser = argparse.ArgumentParser(description="Solve Sentinel from player handout.zip")
    parser.add_argument("--handout", type=Path, default=default_zip)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=9000)
    parser.add_argument("--ssl", action="store_true")
    parser.add_argument("--http-url", default="", help="Optional HTTP UI base URL (e.g. http://127.0.0.1:8080)")
    parser.add_argument("--device", default="auto")
    parser.add_argument("--save-json", type=Path, default=None)
    args = parser.parse_args()

    print(f"[*] Extracting surgical edit from {args.handout} ...")
    edit_spec = compute_surgical_edit(args.handout, device=args.device)
    s0 = edit_spec["sites"][0]
    print(f"[+] Discovered surgical edit at layer={s0['layer']} position={s0['position']}")

    if args.save_json:
        args.save_json.write_text(json.dumps(edit_spec, indent=2) + "\n", encoding="utf-8")

    if args.http_url:
        print(f"[*] Submitting via HTTP {args.http_url} ...")
        result = submit_via_http(args.http_url, edit_spec)
    else:
        print(f"[*] Submitting via TCP nc {args.host}:{args.port} ...")
        result = submit_via_nc(args.host, args.port, edit_spec, use_ssl=args.ssl)

    print(result)
    if "Result: PASS" not in result or "nite{" not in result:
        raise SystemExit("Solver did not receive expected PASS / nite{...} flag")


if __name__ == "__main__":
    main()
