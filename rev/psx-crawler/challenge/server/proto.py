"""Python mirror of src/game/net_proto.[ch]. Keep both in sync."""
import hashlib, hmac, struct

VERSION = 3
MAX_PAYLOAD = 32
HELLO, WELCOME, CLAIM_REQ, CLAIM_RESP, RESET_REQ, RESET_ACK, PING, PONG, BYE = 0x01, 0x02, 0x10, 0x11, 0x12, 0x13, 0x20, 0x21, 0x30
NONCE_LEN, PROOF_LEN = 8, 8


def derive_key(code: bytes) -> bytes:
    """K = BLAKE2s-256("CRAWL-DIM-K1" || secret code). Mirrors src/game/dim.c and tools/make_dimension.py."""
    return hashlib.blake2s(b"CRAWL-DIM-K1" + bytes(code), digest_size=32).digest()


def proof(key: bytes, nonce: bytes, mtype: int, rid: int) -> bytes:
    """Mirrors net_proof() in src/game/net_proto.c: keyed BLAKE2s, 8 bytes, over nonce | type | req_id."""
    return hashlib.blake2s(bytes(nonce) + bytes([mtype, rid]), key=key, digest_size=PROOF_LEN).digest()


def proof_ok(key: bytes, nonce: bytes, mtype: int, rid: int, got: bytes) -> bool:
    return hmac.compare_digest(proof(key, nonce, mtype, rid), bytes(got))


def crc16(data: bytes) -> int:
    c = 0xFFFF
    for b in data:
        c ^= b << 8
        for _ in range(8):
            c = ((c << 1) ^ 0x1021) & 0xFFFF if c & 0x8000 else (c << 1) & 0xFFFF
    return c


def cobs_encode(data: bytes) -> bytes:
    out = bytearray([0]); code_at = 0; code = 1
    for b in data:
        if b == 0:
            out[code_at] = code; code = 1; code_at = len(out); out.append(0)
        else:
            out.append(b); code += 1
            if code == 0xFF:
                out[code_at] = code; code = 1; code_at = len(out); out.append(0)
    out[code_at] = code
    return bytes(out)


def cobs_decode(data: bytes):
    out = bytearray(); i = 0
    while i < len(data):
        code = data[i]; i += 1
        if code == 0:
            return None
        if i + code - 1 > len(data):
            return None
        out += data[i:i + code - 1]; i += code - 1
        if code != 0xFF and i < len(data):
            out.append(0)
    return bytes(out)


def build(msg_type: int, payload: bytes = b"") -> bytes:
    raw = bytes([msg_type, len(payload)]) + payload
    raw += struct.pack("<H", crc16(raw))
    return cobs_encode(raw) + b"\x00"


class Parser:
    """Feed bytes, get (type, payload) tuples. Bad frames are dropped; 0x00 always resyncs."""
    def __init__(self):
        self.buf = bytearray()

    def feed(self, data: bytes):
        for b in data:
            if b != 0:
                self.buf.append(b)
                if len(self.buf) > 80:       # longer than any legal frame
                    self.buf.clear(); self.buf.append(0xFF)   # poison until next delimiter (decode will fail)
                continue
            frame, self.buf = bytes(self.buf), bytearray()
            if not frame:
                continue
            raw = cobs_decode(frame)
            if raw is None or len(raw) < 4:
                continue
            n = raw[1]
            if n > MAX_PAYLOAD or len(raw) != 4 + n:
                continue
            if struct.unpack("<H", raw[2 + n:4 + n])[0] != crc16(raw[:2 + n]):
                continue
            yield raw[0], raw[2:2 + n]


# --- player identity preamble: the bridge sends one line before any frame:  "CRAWLER1 " + 32 lowercase hex + "\n"  ---
PREAMBLE_MAGIC = b"CRAWLER1 "
PREAMBLE_MAX = 64            # bytes the server will read while waiting for the newline
PREAMBLE_TIMEOUT_S = 5


def preamble(secret_hex: str) -> bytes:
    return PREAMBLE_MAGIC + secret_hex.encode() + b"\n"


def parse_preamble(line: bytes):
    """line without the newline -> the 32-hex secret, or None if malformed"""
    import re
    m = re.fullmatch(rb"CRAWLER1 ([0-9a-f]{32})", line)
    return m.group(1).decode() if m else None


def player_id(secret_hex: str) -> str:
    """what the server stores: a hash, so a leaked state file does not leak the secret the bridge holds"""
    return "p:" + hashlib.sha256(bytes.fromhex(secret_hex)).hexdigest()[:32]
