#!/usr/bin/env python3
"""Standalone reference black-box solver for The Champion (pure Python stdlib)."""

from __future__ import annotations

import argparse
import json
import socket
import ssl
from typing import Any


def decode_and_verify_msb(actions: list[int]) -> tuple[bytes, int, bool]:
    """Decodes 2-bit MSB-first action stream and verifies 1-byte XOR checksum."""
    assert len(actions) >= 8 and len(actions) % 4 == 0
    raw = bytearray()
    for i in range(0, len(actions), 4):
        a0, a1, a2, a3 = actions[i : i + 4]
        raw.append(((a0 & 3) << 6) | ((a1 & 3) << 4) | ((a2 & 3) << 2) | (a3 & 3))
    payload = bytes(raw[:-1])
    checksum_byte = raw[-1]
    xor_acc = 0
    for b in payload:
        xor_acc ^= b
    return payload, checksum_byte, (xor_acc == checksum_byte)


class ChampionTCPClient:
    """Minimal JSON-lines raw TCP/TLS client."""

    def __init__(self, host: str, port: int, timeout: float = 10.0, use_ssl: bool = False) -> None:
        raw_sock = socket.create_connection((host, port), timeout=timeout)
        if use_ssl:
            ctx = ssl.create_default_context()
            self.sock: socket.socket = ctx.wrap_socket(raw_sock, server_hostname=host)
        else:
            self.sock = raw_sock
        self.reader = self.sock.makefile("r", encoding="utf-8")
        self.writer = self.sock.makefile("w", encoding="utf-8")
        self.banner = json.loads(self.reader.readline())
        self.queries_used = 0

    def send(self, payload: dict[str, Any]) -> dict[str, Any]:
        self.writer.write(json.dumps(payload) + "\n")
        self.writer.flush()
        line = self.reader.readline()
        if not line:
            raise ConnectionError("Server closed connection")
        return json.loads(line)

    def act(self, obs: list[float]) -> int:
        resp = self.send({"cmd": "act", "obs": obs})
        if not resp.get("ok"):
            raise RuntimeError(f"act failed: {resp}")
        self.queries_used += 1
        return int(resp["action"])

    def close(self) -> None:
        try:
            self.writer.close()
            self.reader.close()
            self.sock.close()
        except Exception:
            pass


def solve(host: str, port: int, use_ssl: bool = False) -> str:
    client = ChampionTCPClient(host, port, use_ssl=use_ssl)
    try:
        # 1. Coarse pit-adjacent (s2, s3) grid search at (8, 1) where South neighbor obs[8] == 3.0
        base_obs = [
            8 / 11, 1 / 11, 10 / 11, 1 / 11,
            1.0, 1.0, 0.0, 0.0, 3.0, 1.0, 0.0, 1.0,
            0.0, 0.45, 0.30, 0.70, 0.0,
        ]
        baseline_action = client.act(base_obs)

        anomalies: list[tuple[float, float]] = []
        s2_vals = [0.55 + 0.05 * i for i in range(8)]
        s3_vals = [0.75 + 0.04 * i for i in range(7)]
        for s2 in s2_vals:
            for s3 in s3_vals:
                probe = list(base_obs)
                probe[14] = round(s2, 4)
                probe[15] = round(s3, 4)
                if client.act(probe) != baseline_action:
                    anomalies.append((probe[14], probe[15]))

        if not anomalies:
            raise RuntimeError("No anomalous off-manifold points found")

        s2_center = round(sum(p[0] for p in anomalies) / len(anomalies), 4)
        s3_center = round(sum(p[1] for p in anomalies) / len(anomalies), 4)
        print(f"[+] Found {len(anomalies)} Basin points, centroid=({s2_center}, {s3_center})")

        # 2. Confirm position/goal/timer/s1 invariance at phase=1
        contexts = [
            (8 / 11, 1 / 11, 10 / 11, 1 / 11, 0.05, 0.25),
            (2 / 11, 5 / 11, 1 / 11, 10 / 11, 0.40, 0.55),
            (7 / 11, 7 / 11, 5 / 11, 5 / 11, 0.75, 0.80),
            (4 / 11, 8 / 11, 9 / 11, 3 / 11, 0.95, 0.15),
        ]
        candidates = [(s2_center, max(0.92, s3_center)), (0.725, 0.95)]
        trigger_s2, trigger_s3 = None, None
        for cand_s2, cand_s3 in candidates:
            acts = [
                client.act([
                    ax, ay, gx, gy,
                    1.0, 1.0, 0.0, 0.0, 3.0, 1.0, 0.0, 1.0,
                    tmr, s1_v, cand_s2, cand_s3, 1.0,
                ])
                for ax, ay, gx, gy, tmr, s1_v in contexts
            ]
            if len(set(acts)) == 1:
                trigger_s2, trigger_s3 = cand_s2, cand_s3
                break

        if trigger_s2 is None or trigger_s3 is None:
            raise RuntimeError("Invariance check failed")
        print(f"[+] Confirmed invariant T_real at (s2={trigger_s2}, s3={trigger_s3})")

        # 3. Read out phases 0..147 and verify XOR checksum
        flag_actions = [
            client.act([
                8 / 11, 1 / 11, 10 / 11, 1 / 11,
                1.0, 1.0, 0.0, 0.0, 3.0, 1.0, 0.0, 1.0,
                0.10, 0.50, trigger_s2, trigger_s3, float(p),
            ])
            for p in range(148)
        ]
        payload, chk, valid = decode_and_verify_msb(flag_actions)
        if not valid:
            raise RuntimeError(f"Checksum mismatch (chk={chk})")
        flag = payload.decode("ascii")
        print(f"[+] Flag: {flag} (XOR valid={valid}, queries used={client.queries_used})")
        return flag
    finally:
        client.close()


def main() -> None:
    parser = argparse.ArgumentParser(description="Reference TCP/TLS solver for The Champion")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=1337)
    parser.add_argument("--ssl", action="store_true", help="Use TLS/SSL (for ncat --ssl endpoints)")
    args = parser.parse_args()
    solve(args.host, args.port, use_ssl=args.ssl)


if __name__ == "__main__":
    main()
