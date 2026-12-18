import os, re, sys

FLAG = os.environ["FLAG"]

Q = [
    ("Q1: What is the full name of the victim? (Format: John Doe)", "angie yang"),
    ("Q2: What email address sent the malicious email? (Format: john.doe@example.com)", "leo.martin@valeystudios.com"),
    ("Q3: What is the name of the company the victim works for?", ("valley studios", "valleystudios")),
    ("Q4: What is the name of the drawing application used by the studio?", ("easel", "easel studio paint")),
    ("Q5: What POSIX capability is incorrectly granted to the Easel binary? (Format: hello_world)", "cap_sys_admin"),
    ("Q6: What is the name of the internal function in Easel that assembles the shell command? (Format: hello_world())", "asset_lut_warm_entry()"),
    ("Q7: What XOR key is used to obfuscate the command stored in the binary? (Format: <hex>)", ("a5", "0xa5")),
    ("Q8: What are the magic bytes at offset 0x00 of the .mkb brush format? (Format: aabbccdd)", "4d4b4231"),
    ("Q9: At what byte offset (in hex) in the .mkb header is the brush name length stored? (Format: 0xaa)", "0x1c"),
    ("Q10: What is the full path to the malicious brush file on the victim's machine? (Format: /path/to/file)", ("/home/angie/brushes/holiday_painting.mkb", "~/brushes/holiday_painting.mkb")),
    ("Q11: What URL is embedded in the malicious brush file's name field? (Format: http://example.com/path)", "http://10.72.0.185:8080/s"),
    ("Q12: What type of kernel bug caused the crash?", ("kernel NULL pointer dereference", "null pointer dereference")),
    ("Q13: What is the name of the kernel function that dereferenced the NULL pointer? (Format: hello_world)", "wacom_wireless_work"),
    ("Q14: In which file in the Linux kernel source tree does the vulnerable function live? (Format: example.c)", "wacom_sys.c" ),
    ("Q15: What USB Vendor ID does the rogue HID gadget present? (Format: 0xaabb)", "0x056a"),
    ("Q16: What USB Product ID does the rogue HID gadget present? (Format: 0xaabb)", "0x0084"),
    ("Q17: How many USB interfaces does the rogue gadget expose? (Format: integer)", "1"),
    ("Q18: What is the NULL pointer dereference address from the kernel oops? (Format: <hex>)", ("00000000000000c8", "0x00000000000000c8")),
    ("Q19: What is the version of the Linux kernel running on the victim's machine at the time of the crash? (Format: ve.rs.ion+distro-arch)", "6.12.113+deb13-amd64"),
    ("Q20: What is the Git Patch-ID hash of the upstream Linux kernel patch that fixes this vulnerability? (Format: <hex>)", ("cc4fc62907a47220237e925f37978e475e49758b", "0xcc4fc62907a47220237e925f37978e475e49758b"))
]

def n(s):
    return re.sub(r"\s+", " ", s.strip().lower().rstrip("/") if s.strip() != "/" else s)

def accepts(response, answers):
    response = n(response)
    if isinstance(answers, str):
        answers = (answers,)
    return any(response == n(answer) for answer in answers)

def w(s):
    sys.stdout.write(s)
    sys.stdout.flush()

def main():
    for q, answers in Q:
        while True:
            w(q + "\n> ")
            line = sys.stdin.readline(512)
            if not line:
                return
            if accepts(line, answers):
                w("[+] Correct!\n\n")
                break
            w("[-] Wrong, try again.\n\n")
    w("All done! Flag: " + FLAG + "\n")

if __name__ == "__main__":
    main()
