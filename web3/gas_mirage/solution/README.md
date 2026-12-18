## Gas Mirage

### Step 1 :- Disassemble the Bytecode

First, disassemble the given bytecode

Run:

``` bash
cast disassemble "$(cat bytecode.txt)"
```

This converts the raw bytecode into readable EVM instructions.

While going through the output, look for these instructions:

-   `JUMPDEST` --- a valid place for execution to jump to.
-   `JUMP` and `JUMPI` --- change the execution path.
-   `CALL` --- calls another contract execution.
-   `LOG0` --- writes data to the transaction logs.
-   `STOP` --- ends execution successfully.
-   `RETURN` --- returns from the current execution.
-   `REVERT` --- stops execution with an error.

From the disassembly, we can map the important parts:

-   `PC 0–6`: Checks whether `CALLER == ADDRESS`.
-   `PC 7–55`: Checks calldata, performs the gas calculation, and
    calculates the jump destination.
-   `PC 56, 60, 64, 68`: The four `REVERT` blocks.
-   `PC 72–202`: The main path. This contains the self-call, gas check,
    flag generation, and final `STOP`.
-   `PC 203–282`: The child path. This contains the checksum check,
    loop, and `RETURN`.

There is only one `STOP`, at PC 202. So our goal is to make sure the
calculated jump land at PC 72.

### Step 2 :- Gate 1: Figure Out the Calldata

Now look at the instructions around PC 7--30.

The contract checks whether the calldata is exactly 8 bytes long. If it
isn't, execution jumps to one of the `REVERT` blocks.

The 8 bytes are split into two 4-byte numbers:

``` text
calldata = x[4 bytes] || y[4 bytes]
```

-   The first 4 bytes are `x`.
-   The last 4 bytes are `y`.

So the first thing we know is:

``` text
calldata length = 8 bytes
```

### Step 3 :- Gates 2 and 3: Work Out the Gas Calculation and JUMP

Next, inspect the instructions between PC 31 and PC 55.

The contract calculates:

``` text
k = x & 0x3ff
```

It then runs:

``` text
MSTORE(k * 32, y)
```

between two `GAS` instructions.

`MSTORE` writes a 32-byte value into EVM memory. Depending on the memory
offset, this can expand memory, and memory expansion costs gas.

The contract uses the difference between the two gas readings to
calculate `burned`.

Over here, the memory-related calculation is:

``` text
burned = 8 + 3 * (k + 1) + ((k + 1) ** 2 // 512)
```

After that, the contract calculates where to jump:

``` text
target = (burned ^ x ^ 0x1ce0) & 0xffff
```

We want this jump to land at PC 72, which is `0x0048`.

Since `k` can only be between 0 and 1023, we can test all 1,024
possibilities with Python instead of doing it by hand.

Run:

``` python
for k in range(1024):
    burned = 8 + 3 * (k + 1) + ((k + 1) ** 2) // 512
    x_lo = (burned ^ 0x1CE0 ^ 0x0048) & 0xFFFF

    if (x_lo & 0x3FF) == k:
        print(f"x_low16 = 0x{x_lo:04x} ({x_lo})")
```

We get:

``` text
x_low16 = 0x0fe4 (4068)
```

So we've found the lower 16 bits of `x`:

``` text
x_low16 = 4068
```

### Step 4 :- Work Out the Child Calc

Now look at the main block starting at PC 72 and the child block
starting at PC 203.

At PC 72, the contract calls itself using `ADDRESS` as the target. This
starts another execution of the same bytecode.

The child starts at PC 0. This time, `CALLER == ADDRESS` is true, so
execution jumps to PC 203.

The child then takes the last byte of `y`:

``` text
q = y & 0xff
```

It checks that the upper 24 bits of `y` match this calculation:

``` text
y[31:8] =
(x ^ (x >> 8) ^ (q * 0x010101)) & 0xffffff
```

In this calculation:

-   `q` decides how many times the loop runs.
-   `x >> 8` shifts `x` right by 8 bits.
-   `q * 0x010101` repeats the byte across three positions.
-   `& 0xffffff` keeps the lowest 24 bits.

We can choose any `q` from 0 to 255 and calculate the matching `y`.

We also need to choose the upper 16 bits of `x`. This value is used in
the gas check later, so it needs to leave enough gas for the remaining
instructions.

For this solution, we'll use:

``` python
x_hi = 900
x_lo = 0x0FE4
q = 255
```

Now calculate `x` and `y`:

``` python
x = (x_hi << 16) | x_lo

y = (
    ((x ^ (x >> 8) ^ (q * 0x010101)) & 0xFFFFFF) << 8
) | q

print(f"calldata = 0x{x:08x}{y:08x}")
```

Output:

``` text
calldata = 0x03840fe4787414ff
```

That's our calldata:

``` text
0x03840fe4787414ff
```

### Step 5 :- Start Anvil and Deploy the Bytecode

Next, we need a local EVM running the Osaka hardfork.

Open a terminal and start Anvil:

``` bash
anvil --hardfork osaka --steps-tracing --enable-tx-gas-limit
```

Leave it running.

Open another terminal in the folder containing `bytecode.txt`.

Load the runtime bytecode and Anvil's default local private key:

``` bash
RUNTIME=$(tr -d ' \\n' < bytecode.txt | sed 's/^0x//')

PK=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

The file contains runtime bytecode, not deployment code. So we add a
small deployment wrapper before deploying it.

The runtime is 283 bytes (`0x011b`), and the wrapper is 12 bytes.

Run:

``` bash
ADDR=$(cast send \\
  --private-key "$PK" \\
  --create "0x61011b600c5f3961011b5ff3${RUNTIME}" \\
  --json | jq -r .contractAddress)

echo "Deployed at: $ADDR"
```

STORE the contract address printed by this command.

### Step 6 :- Find the Right Gas Limit

Now look at the main execution block between PC 94 and PC 130.

After the child call finishes, the parent checks how much gas is left.
We'll call that value `R`.

The contract requires:

``` text
x_hi < R < x_hi + 16
```

We chose:

``` text
x_hi = 900
```

So the condition becomes:

``` text
900 < R < 916
```

We need to find a transaction gas limit that leaves `R` inside this
range.

Instead of calculating the gas cost of every instruction ourselves,
we'll use Anvil's trace output.

First, test the transaction with a gas limit of 60,000.

Run:

``` bash
cast rpc debug_traceCall \\
  '{"from":"0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266","to":"'"$ADDR"'","gas":"0xea60","data":"0x03840fe4787414ff"}' \\
  latest '{"enableMemory":false}' \\
  | python3 -c '
import json, sys

logs = json.load(sys.stdin)["structLogs"]

i = next(
    idx for idx, log in enumerate(logs)
    if log["depth"] == 1 and log["pc"] == 0x5e
)

r_probe = int(logs[i + 1]["stack"][-1], 16)

print("R at 60000:", r_probe)
print("Gas limit for R=908:", 60000 + (908 - r_probe))
'
```

Expected output:

``` text
R at 60000: 23281
Gas limit for R=908: 37627
```

We can adjust the gas limit using the difference between the gas we want
and the gas we measured. In this calibration, changing the transaction
gas limit shifts the measured remaining gas by the same amount.

We'll aim for `R = 908`, which is inside the required range:

``` text
900 < 908 < 916
```

So the gas limit we need is:

``` text
37627
```

### Step 7 :- Run the Transaction and Get the Flag

We now have the values we need:

``` text
Calldata:
0x03840fe4787414ff

Gas limit:
37627
```

Send the transaction:

``` bash
cast send \\
  --private-key "$PK" \\
  --gas-limit 37627 \\
  "$ADDR" \\
  0x03840fe4787414ff \\
  --json \\
  | python3 -c '
import json, sys

receipt = json.load(sys.stdin)

print("Transaction status:", receipt["status"])

if receipt["status"] != "0x1":
    print("Transaction failed")
    sys.exit(1)

flag = bytes.fromhex(
    receipt["logs"][0]["data"][2:]
).decode()

print("Flag:", flag)
'
```

Expected output:

``` text
Transaction status: 0x1
Flag: nite{b0ul3vard_0f_br0k3n_0pc0de5}
```

Once the main execution reaches its final `STOP`, the contract emits the
flag in the transaction receipt logs.

### Final Result

``` text
Calldata:
0x03840fe4787414ff

Gas limit:
37627

Flag:
nite{b0ul3vard_0f_br0k3n_0pc0de5}
```
