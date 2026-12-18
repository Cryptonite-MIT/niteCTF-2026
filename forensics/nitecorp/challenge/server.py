import os, re, sys

FLAG = os.environ["FLAG"]

Q = [
    ("Q1: What was the email address of the target victim? (Format: john.doe@example.com)", "vnutri94@gmail.com"),
    ("Q2: What was the CVE used to infiltrate the system? (Format: CVE-0000-0000)", ("cve-2025-8088",)),
    ("Q3: What is the IP for the attacker's initial C2 server? (Format: 10.0.0.0)", ("10.0.3.2", "10.0.3.2:8080")),
    ("Q4: What is the victim's internal IP? (Format: 10.0.0.0)", "10.0.3.15"),
    ("Q5: List the files executed by the process chain from Startup to Loader. (Format: FileName1.xxx_FileName2.xxx_FileName3.xxx)", "networkdiagnosticshandler.hta_~df4b00.dat_g5606.db"),
    ("Q6: What is the value of the key used by the loader? (Format: XXXX-XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX)", "nite-7c4e1a92-3b6d-4f08-9a5e-d2c81b7f6043"),
    ("Q7: What URL did the collector use, and what was the TypedPaths\\url2 value? (Format: collectorurl_url2)", re.compile(r"http://10.0.3.2:9100/upload/8t7c1rp6_http://10.0.3.2:9001/static-cdn-9f2c")),
]

def n(s):
    return re.sub(r"\s+", " ", s.strip().lower().rstrip("/") if s.strip() != "/" else s)

def accepts(response, answers):
    response = n(response)
    if isinstance(answers, re.Pattern):
        return answers.fullmatch(response) is not None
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
