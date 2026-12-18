from sage.all import inverse_mod
import hashlib, os, fcntl
from random import SystemRandom
from Crypto.Cipher import AES
from exchange import FP, ORD, session, pack, base_x, base_y, G256, n256, p256
from secret import f1, f2, gen_line, dB
ld = 100
KW = 120 - ld
CW = 256 - KW
SIG_LIMIT = 2
SIG_FILE = os.environ.get("SIGFILE", "/tmp/sig_budget")
d2 = int.from_bytes(f2, 'big')
_sr = SystemRandom()

def say(x): print(x, flush=True)

def step(state, P, Q):
    T = state * P
    s_next = int(T.xy()[0])
    R = s_next * Q
    return s_next, int(R.xy()[0])

def take_budget():
    with open(SIG_FILE, "a+") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        fh.seek(0); data = fh.read().strip()
        cnt = int(data) if data else 0
        if cnt >= SIG_LIMIT:
            fcntl.flock(fh, fcntl.LOCK_UN); return False
        fh.seek(0); fh.truncate(); fh.write(str(cnt + 1)); fh.flush()
        fcntl.flock(fh, fcntl.LOCK_UN); return True

def menu():
    say("1) tap the line")
    say("2) intercept a transmission")
    say("3) place a call to bob")
    say("4) leave bob a voicemail")
    say("5) hang up")

def new_tap():
    s = _sr.randint(1, p256 - 1)
    P, Q = gen_line()
    leaked = []
    for _ in range(3):
        s, o = step(s, P, Q); leaked.append(o >> 16)
    s, o4 = step(s, P, Q)
    _a = int.from_bytes(hashlib.sha256(o4.to_bytes(32,'big')).digest(), 'big') % FP or 1
    s, o5 = step(s, P, Q)
    keph = int.from_bytes(hashlib.sha256(o5.to_bytes(32,'big')).digest(), 'big') % ORD or 1
    G, B, shared = session(_a, dB, keph)
    key = hashlib.sha256(pack(shared)).digest()[:16]
    ct1 = AES.new(key, AES.MODE_CTR, nonce=b'\x00'*8).encrypt(f1)
    return s, P, Q, leaked, G, B, ct1
s, P, Q, leaked, G, B, ct1 = new_tap()
ic = 0

while True:
    menu()
    try:
        choice = input().strip()
    except EOFError:
        break
    if choice == "1":
        s, P, Q, leaked, G, B, ct1 = new_tap(); ic = 0
        say("you splice into the line. the carrier settles.")
        say("P " + hex(int(P.xy()[0])) + " " + hex(int(P.xy()[1])))
        say("Q " + hex(int(Q.xy()[0])) + " " + hex(int(Q.xy()[1])))
    elif choice == "2":
        if ic < len(leaked):
            say("a transmission slips past -- you catch only the high bits.")
            say("out " + hex(leaked[ic])); ic += 1
        else:
            say("the line's gone quiet. re-tap for a fresh splice.")
    elif choice == "3":
        say("bob picks up. a handshake runs over the line before either of you speaks.")
        say("G " + hex(base_x(G)) + " " + hex(base_y(G)))
        say("B " + hex(base_x(B)) + " " + hex(base_y(B)))
        say("ct " + ct1.hex())
    elif choice == "4":
        say("no answer. the line goes to voicemail. leave your message for bob.")
        try:
            msg = input()
        except EOFError:
            break
        if not take_budget():
            say("the answering machine's tape is full. bob will never hear it."); continue
        m = msg.strip().encode()
        h = int.from_bytes(hashlib.sha256(m).digest(), 'big') % n256
        s, oc = step(s, P, Q)
        ck = oc >> KW
        d_top = d2 >> ld
        k = ((d_top << CW) + ck) % n256
        if k == 0: continue
        r = int((k * G256).xy()[0]) % n256
        if r == 0: continue
        sig = int(inverse_mod(k, n256) * (h + d2 * r) % n256)
        say("bob's answering machine signs your message and hangs up.")
        say("msg " + m.hex())
        say("r " + hex(r))
        say("s " + hex(sig))
    elif choice == "5":
        say("the line clicks dead."); break
    else:
        say("bob doesn't understand that.")
