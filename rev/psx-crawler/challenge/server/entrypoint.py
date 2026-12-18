#!/usr/bin/env python3
"""Container entrypoint: prepares the network key and the state folder, then runs and supervises server.py as an unprivileged user.

  network key : -e DIM_KEY=<64 hex>   (or a file mounted at /run/secrets/dim_key)
  Optional    : PORT (7777), SERVER_ARGS (extra server.py flags, e.g. "--max-new-ids-per-ip 0")
"""
import os, re, shlex, signal, subprocess, sys, time

E = os.environ
APP = os.path.dirname(os.path.abspath(__file__))
DATA, RUN = E.get("DATA_DIR", "/data"), E.get("RUN_DIR", "/run/crawler")
STATE = f"{DATA}/state"
UID = GID = 10002
PORT = E.get("PORT", "7777")
ROOT = os.getuid() == 0
stop, proc = False, None


def die(msg):
    print("ERROR:", msg, file=sys.stderr, flush=True); sys.exit(1)


def write_private(path, data):
    tmp = path + ".tmp"
    with os.fdopen(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "wb") as f: f.write(data)
    os.chmod(tmp, 0o600)
    if ROOT: os.chown(tmp, UID, GID)
    os.replace(tmp, path)


def prepare_key():
    v = E.get("DIM_KEY", "").strip()
    f = E.get("DIM_KEY_FILE", "/run/secrets/dim_key")
    if not v and os.path.exists(f): v = open(f).read().strip()
    if not re.fullmatch(r"[0-9a-fA-F]{64}", v):
        die("network key missing or not 64 hex characters: pass  -e DIM_KEY=\"$(cat dim_key.hex)\"  or mount the file at /run/secrets/dim_key")
    write_private(f"{RUN}/dim_key", v.lower().encode() + b"\n")


def start():
    cmd = [sys.executable, f"{APP}/server.py", "--host", "0.0.0.0", "--port", PORT, "--state", f"{STATE}/state.json",
           "--dim-key", f"{RUN}/dim_key", "--slots", f"{APP}/slots_wire.json"] + shlex.split(E.get("SERVER_ARGS", ""))
    env = {k: v for k, v in E.items() if k != "DIM_KEY"}                    # the key is a file for the server, not an environment variable
    return subprocess.Popen(cmd, env=env, cwd=APP, **(dict(user=UID, group=GID, extra_groups=[]) if ROOT else {}))


def on_signal(sig, frame):
    global stop; stop = True


def main():
    global proc
    signal.signal(signal.SIGTERM, on_signal); signal.signal(signal.SIGINT, on_signal)
    os.makedirs(RUN, exist_ok=True); os.chmod(RUN, 0o755); os.makedirs(STATE, exist_ok=True)
    if ROOT: os.chown(STATE, UID, GID)
    prepare_key()
    proc = start()
    while not stop:
        rc = proc.poll()
        if rc is not None: print(f"server exited with {rc}", flush=True); sys.exit(rc or 1)     # docker's restart policy takes over
        time.sleep(1)
    proc.terminate()
    try: proc.wait(10)
    except subprocess.TimeoutExpired: proc.kill(); proc.wait()


if __name__ == "__main__":
    main()
