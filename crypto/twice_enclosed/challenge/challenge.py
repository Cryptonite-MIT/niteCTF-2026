import secrets
from Crypto.Cipher import AES
from secret import FLAG 
MESSAGE = b"i'll ask nicely, please give me the flag"
T = 4
 
 
def gf128_mul(x, y):
    R = 0xe1 << 120
    z = 0
    v = y
    for i in range(128):
        if (x >> (127 - i)) & 1:
            z ^= v
        if v & 1:
            v = (v >> 1) ^ R
        else:
            v >>= 1
    return z
 
 
def to_blocks(data):
    return [data[i:i + 16] for i in range(0, len(data), 16)]
 
 
def pad16(data):
    if len(data) % 16:
        data = data + b'\x00' * (16 - len(data) % 16)
    return data
 
 
def ghash(h, blocks):
    y = 0
    for b in blocks:
        y = gf128_mul(y ^ int.from_bytes(b, 'big'), h)
    return y
 
 
def ghash_message(h, data):
    blocks = to_blocks(pad16(data))
    blocks.append((len(data) * 8).to_bytes(16, 'big'))
    return ghash(h, blocks)
 
 
if __name__ == "__main__":
    k1 = secrets.token_bytes(16)
    k2 = secrets.token_bytes(16)
    nonce1 = secrets.token_bytes(16)
    ecb1 = AES.new(k1, AES.MODE_ECB)
    ecb2 = AES.new(k2, AES.MODE_ECB)
    h1 = int.from_bytes(ecb1.encrypt(b'\x00' * 16), 'big')
    h2 = int.from_bytes(ecb2.encrypt(b'\x00' * 16), 'big')
    mask1 = int.from_bytes(ecb1.encrypt(nonce1), 'big')

    def tag1(message):
        return ghash_message(h1, message) ^ mask1

    def tag2(message, nonce2):
        mask2 = int.from_bytes(ecb2.encrypt(nonce2.to_bytes(16, 'big')), 'big')
        return ghash_message(h2, message) ^ mask2

    print('All inputs are hex, length a multiple of 32 hex chars (16 bytes)')
    print()
    while True:
        print('1: query')
        print('2: forge')
        choice = input('>> ')
        choice = choice.strip()

        if choice == '1':
            message = input('hex >> ')
            message = bytes.fromhex(message.strip())
            if message == MESSAGE:
                print('nope')
                continue
            t1 = tag1(message)
            t2 = tag2(message, t1)
            print(format(t1 >> (128 - T), '0%dx' % (T // 4)))
            print(format(t2, '032x'))
        elif choice == '2':
            message = bytes.fromhex(input('message hex >> ').strip())
            claimed = int(input('claimed tag2 hex >> ').strip(), 16)
            nonce2 = tag1(message)
            real = tag2(MESSAGE, nonce2)
            if real == claimed:
                print('here is your flag')
                print(FLAG)
            else:
                print('nope')
        else:
            print('invalid')
