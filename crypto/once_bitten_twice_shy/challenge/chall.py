from Crypto.Util.number import *
import os, sys, signal

flag = os.getenv("FLAG")

signal.signal(signal.SIGALRM, lambda *_: sys.exit("\nTime's up!"))
signal.alarm(45)

n = getPrime(90)
a = getRandomRange(2, n)
b = getRandomRange(2, n)
s0 = getPrime(90)

def lcg(s):
    while True:
        s = (a*s+b) % n
        yield s
generator = lcg(s0)

states = [next(generator) for i in range(91)]
hs = [state & 1 for state in states]

print(f"{n = }\n{a = }\n{b = }\n")
print(f"{hs = }\n")

print(flag if int(input("s0 = ")) == s0 else "Better luck next time!")