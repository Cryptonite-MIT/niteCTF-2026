import sys, readline
from dissect.apfs import APFS
from dissect.volume import disk
from dissect.evidence.ewf import EWF
c = APFS(disk.Disk(EWF(open("/Users/pineapple/Desktop/evidence.E01", "rb")).open()).partitions[1].open())
data = [v for v in c.volumes if v.name == "Data"][0]
cwd = ""
def resolve(path):
    if not path or path == "/": return data.root, ""
    full = path.strip("/") if path.startswith("/") else (cwd + "/" + path).strip("/")
    n, clean = data.root, []
    for x in full.split("/"):
        if not x or x == ".": continue
        if x == "..":
            if clean:
                clean.pop()
                n = data.root
                for p in clean: n = n.get(p).inode
            continue
        n = n.get(x).inode
        clean.append(x)
    return n, "/".join(clean)
while True:
    try: cmd = input(f"/{cwd}$ ").strip()
    except (EOFError, KeyboardInterrupt): print(); break
    if not cmd: continue
    if cmd == "exit": break
    try:
        if cmd == "ls" or cmd.startswith("ls "):
            target = cmd[3:].strip() if cmd.startswith("ls ") else None
            n = resolve(target)[0] if target else resolve("/" + cwd)[0]
            for name in sorted(n.listdir()):
                if name in (".", ".."): continue
                e = n.get(name).inode
                print(f"  {'d' if e.is_dir() else 'f'} {e.size:>10}  {name}")
        elif cmd.startswith("cd "):
            p = cmd[3:].strip()
            if p == "/": cwd = ""; continue
            n, resolved = resolve(p)
            if n.is_dir(): cwd = resolved
            else: print("not a directory")
        elif cmd.startswith("cat "):
            sys.stdout.buffer.write(resolve(cmd[4:].strip())[0].open().read())
            sys.stdout.buffer.flush()
            print()
        elif cmd.startswith("xxd "):
            raw = resolve(cmd[4:].strip())[0].open().read()[:256]
            for i in range(0, len(raw), 16):
                h = " ".join(f"{b:02x}" for b in raw[i:i+16])
                a = "".join(chr(b) if 32 <= b < 127 else "." for b in raw[i:i+16])
                print(f"  {i:08x}: {h:<48} {a}")
        elif cmd.startswith("info "):
            n = resolve(cmd[5:].strip())[0]
            print(f"  size={n.size}  btime={n.btime}  mtime={n.mtime}  ctime={n.ctime}  atime={n.atime}")
        elif cmd.startswith("find "):
            name = cmd[5:].strip()
            def search(node, path):
                for entry in node.listdir():
                    if entry in (".", ".."): continue
                    e = node.get(entry).inode
                    if name in entry: print(f"  /{path}/{entry}")
                    if e.is_dir():
                        try: search(e, f"{path}/{entry}")
                        except: pass
            search(data.root, "")
        elif cmd.startswith("extract "):
            parts = cmd[8:].strip().split(" ", 1)
            n = resolve(parts[0])[0]
            out = parts[1] if len(parts) > 1 else parts[0].split("/")[-1]
            with open(out, "wb") as f: f.write(n.open().read())
            print(f"  -> {out} ({n.size} bytes)")
    except Exception as ex: print(f"  ERROR: {ex}")
