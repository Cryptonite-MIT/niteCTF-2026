#!/usr/bin/env python3
"""Crawler game server: the framed protocol of proto.py over plain TCP.

  python3 server/server.py --dim-key dim_key.hex [--state state.json] [--port 7777]

* Many players at once (asyncio). Each connection starts with the identity line "CRAWLER1 <32 hex>\\n" sent by the player's bridge;
  progress is stored under sha256(secret). The id the PS1 writes in HELLO is ignored.
* New identities are limited per address and in total, idle ones are forgotten (see the flags).
* Claims: slots are served in order, one per --min-interval-ms per player (COOLDOWN + retry_ms), DONE after the last slot.
  Reset sets the index to 0 but keeps the cooldown. A retransmitted request gets the cached reply, never a second slot.
* Dimension proof: HELLO is answered with a random nonce; every CLAIM/RESET carries BLAKE2s(key=K, nonce|type|req_id)[:8].
  Wrong proof -> CLAIM_DENIED; 3 wrong proofs -> connection dropped. K comes from --dim-key (tools/make_dimension.py).
"""
import argparse, asyncio, json, os, secrets, struct, sys, time
import proto

CLAIM_OK, CLAIM_DONE, CLAIM_COOLDOWN, CLAIM_RETRY, CLAIM_DENIED = 0, 1, 2, 3, 4
MAX_BAD_PROOFS = 3
TILE_PX = 16            # Unity units -> PS1 pixels (must match tools/export_scene.py)
IDLE_TIMEOUT_S = 120
MAX_JUNK_BYTES = 4096   # bytes without one valid frame before we hang up
MAX_FRAMES_PER_S = 50


def load_slots(path):
    """Plain list = Unity units (x, y up). {"format": "wire-px", "slots": [[x, y], ...]} = already in wire units (tools/make_slots.py)."""
    d = json.load(open(path))
    if isinstance(d, dict):
        if d.get("format") != "wire-px": raise SystemExit(f"{path}: unknown slot file format")
        return [(int(x), int(y)) for x, y in d["slots"]]
    return [(round(x * TILE_PX), round(-y * TILE_PX)) for x, y in d]


class State:
    def __init__(self, path, slots, min_interval_ms=100, max_new_per_ip=60, max_players=5000, prune_days=30):
        self.path, self.slots, self.min_ms = path, slots, min_interval_ms
        self.max_new_per_ip, self.max_players, self.prune_s = max_new_per_ip, max_players, prune_days * 86400
        self.players = json.load(open(path)) if path and os.path.exists(path) else {}
        self.ip_new, self.last_prune = {}, 0.0
        now = int(time.time())
        for p in self.players.values(): p.setdefault("last_seen", now)
        self.prune(now, force=True)

    def save(self):
        if self.path:
            tmp = self.path + ".tmp"
            json.dump(self.players, open(tmp, "w")); os.replace(tmp, self.path)

    def prune(self, now, force=False):
        """forget identities idle for prune_days and old per-address counters (at most every 10 minutes)"""
        if not force and now - self.last_prune < 600: return
        self.last_prune = now
        if self.prune_s:
            old = [d for d, p in self.players.items() if now - p["last_seen"] > self.prune_s]
            for d in old: del self.players[d]
            if old: self.save()
        self.ip_new = {ip: ts for ip, ts in self.ip_new.items() if any(now - t < 3600 for t in ts)}

    def player(self, dev):
        return self.players.setdefault(dev, {"next": 0, "last_claim_ms": 0, "last_id": 0, "last_type": 0, "last_resp": "", "last_seen": int(time.time())})

    def admit(self, dev, ip, now):
        """-> (ok, reason). Known identities always get in; NEW ones are limited per address and in total."""
        self.prune(now)
        if dev not in self.players:
            if len(self.players) >= self.max_players: return False, "player table full"
            recent = [t for t in self.ip_new.get(ip, []) if now - t < 3600]
            if self.max_new_per_ip and len(recent) >= self.max_new_per_ip:
                self.ip_new[ip] = recent; return False, f"too many new identities from {ip}"
            self.ip_new[ip] = recent + [now]
        self.player(dev)["last_seen"] = int(now)
        return True, ""

    def claim(self, p, now_ms):
        """-> (status, x, y, retry_ms)"""
        last = p["last_claim_ms"]
        if last and now_ms - last < self.min_ms: return CLAIM_COOLDOWN, 0, 0, int(self.min_ms - (now_ms - last))
        if p["next"] >= len(self.slots): return CLAIM_DONE, 0, 0, 0
        x, y = self.slots[p["next"]]
        p["next"] += 1; p["last_claim_ms"] = now_ms
        return CLAIM_OK, x, y, 0


async def read_preamble(reader):
    """-> (secret_hex, bytes after the newline) or (None, b'') if missing, malformed, too long or too slow"""
    buf, end = b"", time.monotonic() + proto.PREAMBLE_TIMEOUT_S
    while b"\n" not in buf:
        left = end - time.monotonic()
        if len(buf) >= proto.PREAMBLE_MAX or left <= 0: return None, b""
        chunk = await asyncio.wait_for(reader.read(proto.PREAMBLE_MAX - len(buf)), left)
        if not chunk: return None, b""
        buf += chunk
    line, rest = buf.split(b"\n", 1)
    return proto.parse_preamble(line), rest


async def handle(reader, writer, st, key):
    peer = writer.get_extra_info("peername"); ip = peer[0] if peer else "?"
    parser, nonce, used, bad = proto.Parser(), None, set(), 0
    junk, win_start, win_frames = 0, time.monotonic(), 0
    try:
        secret, pending = await read_preamble(reader)
        if secret is None: print("rejected (no valid identity line)", peer); return
        dev = proto.player_id(secret)
        ok, why = st.admit(dev, ip, time.time())
        if not ok: print("rejected:", why); return
        print("connect", peer, dev)
        while True:
            data = pending or await asyncio.wait_for(reader.read(256), IDLE_TIMEOUT_S); pending = b""
            if not data: break
            valid = 0
            for mtype, pl in parser.feed(data):
                valid += 1; win_frames += 1; p = st.player(dev)
                if mtype == proto.HELLO:
                    if len(pl) != 9 or pl[0] != proto.VERSION:
                        writer.write(proto.build(proto.WELCOME, b"\x01")); continue
                    p.update(last_id=0, last_type=0, last_resp="")                 # replay cache is per session
                    nonce, used = secrets.token_bytes(proto.NONCE_LEN), set()
                    writer.write(proto.build(proto.WELCOME, b"\x00" + nonce))
                elif mtype == proto.BYE:
                    nonce, used = None, set()                                       # a new HELLO is needed
                elif mtype in (proto.CLAIM_REQ, proto.RESET_REQ) and nonce and len(pl) == 1 + proto.PROOF_LEN:
                    rid = pl[0]
                    if not proto.proof_ok(key, nonce, mtype, rid, pl[1:]):
                        bad += 1; print("bad proof from", dev, f"({bad})")
                        writer.write(proto.build(proto.CLAIM_RESP, struct.pack("<BBhhH", rid, CLAIM_DENIED, 0, 0, 0)))
                        if bad >= MAX_BAD_PROOFS: await writer.drain(); return
                        continue
                    retransmit = p["last_id"] == rid and p["last_type"] == mtype
                    if (mtype, rid) in used and not retransmit: continue            # replayed frame inside the session
                    used.add((mtype, rid))
                    if retransmit:
                        resp = bytes.fromhex(p["last_resp"])
                    elif mtype == proto.CLAIM_REQ:
                        status, x, y, retry = st.claim(p, int(time.time() * 1000))
                        resp = proto.build(proto.CLAIM_RESP, struct.pack("<BBhhH", rid, status, x, y, retry))
                    else:
                        p["next"] = 0; resp = proto.build(proto.RESET_ACK, bytes([rid]))   # cooldown deliberately kept
                    p.update(last_id=rid, last_type=mtype, last_resp=resp.hex())
                    st.save(); writer.write(resp)
                elif mtype == proto.PING:
                    writer.write(proto.build(proto.PONG, pl))
            junk = 0 if valid else junk + len(data)
            now = time.monotonic()
            if now - win_start >= 1.0: win_start, win_frames = now, 0
            if junk > MAX_JUNK_BYTES or win_frames > MAX_FRAMES_PER_S: print("dropping abusive connection", peer); break
            await writer.drain()
    except (ConnectionError, asyncio.TimeoutError, OSError):
        pass
    finally:
        print("disconnect", peer); writer.close()


async def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    here = os.path.dirname(os.path.abspath(__file__))
    ap.add_argument("--host", default="0.0.0.0"); ap.add_argument("--port", type=int, default=7777)
    ap.add_argument("--dim-key", default=os.path.join(here, "dim_key.hex"), help="file with the 32-byte network key as hex")
    ap.add_argument("--slots", default=os.path.join(here, "slots_wire.json"))
    ap.add_argument("--state", help="JSON file for player progress (omit = progress is lost on restart)")
    ap.add_argument("--min-interval-ms", type=int, default=100)
    ap.add_argument("--max-new-ids-per-ip", type=int, default=60, help="new identities per address per hour (0 = no limit; raise it for players behind one NAT)")
    ap.add_argument("--max-players", type=int, default=5000)
    ap.add_argument("--prune-days", type=int, default=30, help="forget identities idle this long (0 = never)")
    a = ap.parse_args()
    if not os.path.exists(a.dim_key): sys.exit(f"missing {a.dim_key}: run  python3 tools/make_dimension.py")
    key = bytes.fromhex(open(a.dim_key).read().strip())
    if len(key) != 32: sys.exit("network key must be 32 bytes (64 hex characters)")
    slots = load_slots(a.slots)
    st = State(a.state, slots, a.min_interval_ms, a.max_new_ids_per_ip, a.max_players, a.prune_days)
    srv = await asyncio.start_server(lambda r, w: handle(r, w, st, key), a.host, a.port)
    print(f"listening on {a.host}:{a.port}, {len(slots)} slots, players={len(st.players)}", flush=True)
    async with srv: await srv.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
