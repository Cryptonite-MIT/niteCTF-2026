import os, re, sys

FLAG = os.environ["FLAG"]

# (prompt, accepted answers)
Q = [
    ('The victim ran a binary out of an archive he downloaded. Windows recorded where it came from in a stream on the downloaded file. Give the full URL recorded as the referrer.', ['https://scene404.to/releases/gta6-pc-b2026']),
    ("The archive's signed executable is not the payload: it loads a DLL from its own directory ahead of the System32 copy, because of the DLL search order. The host process has exited, so that DLL is in no module list, but its PE header still survives in the raw image. Recover it and give the TimeDateStamp field of its COFF file header, in hex.", ['0x6b19513d']),
    ('The executable the user ran was renamed to look like part of the game. Its own PE version resource still names the original product. Give the OriginalFilename recorded in that resource.', ['BGInfo.exe', 'bginfo.exe', 'BGInfo']),
    ('The elevated stage was launched through a signed Windows binary used as a LOLBin, and its command line is still recoverable. Give the host image name, the DLL, and the export it invoked, in the form host.exe,module.dll,Export', ['rundll32.exe,amdfwtk.dll,AMDFirmwareInit', 'rundll32.exe,amdfwtk.dll,amdfirmwareinit']),
    ("The driver's device object is created without a characteristics flag that would make Windows enforce its DACL on opens performed through the device's symbolic link. Name that missing flag (symbolic name or its value).", ['FILE_DEVICE_SECURE_OPEN', 'file_device_secure_open', '0x100', '0x00000100']),
    ('One running process is absent from the active process list. Give the virtual address of its _EPROCESS structure.', ['0x9387c9f330c0', '0xffff9387c9f330c0']),
    ("The hidden process does not run under the token it was created with; its primary token was replaced. Which process's token does it now hold?", ['lsass.exe']),
    ('That driver is validly vendor-signed and is not on any blocklist, so where it lives is not evidence. It creates exactly one device object; no plugin prints it. Give the kernel virtual address of that DEVICE_OBJECT and the kernel virtual address of its security descriptor, separated by an underscore.', ['0xffff9387c9217e10_0xffffdf0ba64fe660', '0x9387c9217e10_0xdf0ba64fe660']),
    ('Which IOCTL in that driver performs the physical memory write used for the token swap? Give it in hex.', ['0x222030', '222030']),
    ("The overwrite of the hidden process was performed through the driver's physical-memory primitive, so its virtual address had to be translated first. Give the physical address of the exact 8 bytes that were overwritten.", ['0x31657308']),
    ('Process-creation events stop partway through the incident even though the monitoring driver is still loaded and running. The attacker removed a notify routine by clearing one slot in a kernel callback array. Give the index of that now-empty slot.', ['5']),
]

def norm(s):
    s = re.sub(r"\s+", " ", s.strip().lower())
    return s.strip(".,;:'\"`")

def _hexeq(a, b):
    try:
        return a.startswith("0x") and b.startswith("0x") and int(a, 16) == int(b, 16)
    except ValueError:
        return False

def accepts(resp, answers):
    r = norm(resp)
    for a in answers:
        an = norm(a)
        if r == an or _hexeq(r, an):
            return True
    return False

def w(s):
    sys.stdout.write(s)
    sys.stdout.flush()

def main():
    total = len(Q)
    for i, (q, answers) in enumerate(Q, 1):
        while True:
            w("[%d/%d] %s\n> " % (i, total, q))
            line = sys.stdin.readline(1024)
            if not line:
                return
            if accepts(line, answers):
                w("[+] Correct!\n\n")
                break
            w("[-] Wrong, try again.\n\n")
    w("All done! Flag: " + FLAG + "\n")

if __name__ == "__main__":
    main()
