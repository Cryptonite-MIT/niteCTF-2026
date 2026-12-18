## Vice City

### The Incident

the victim downloads an archive from `scene404.to`. it's a GTA VI PC beta crack. he extracts it into `Downloads\GTA6_PC_unofficial_b2026\` and runs `validator.exe`.

now, `validator.exe` is not malware, it's just `bginfo.exe`, the real Sysinternals BGInfo, with a new name. it carries a genuine Microsoft signature, so SmartScreen stays quiet. it imports three symbols from `snmpapi.dll`, and the loader looks for that DLL next to the binary before it looks in `System32`.

the malicious DLL runs inside the signed process. no unsigned binary is ever executed.

From there:

1. the DLL does a UAC bypass through CMSTPLUA: `CoGetObject("Elevation:Administrator!new:{3E5FC7F9-9A51-4367-9063-A120244FBEC7}")` then `ICMLuaUtil::ShellExec`. it also spoofs the PEB so the new process reports its image as `explorer.exe`. since the user is an admin, there is an admin token to borrow and no prompt appears.
2. the elevated stage runs `rundll32.exe C:\ProgramData\AMD\calib\amdfwtk.dll,AMDFirmwareInit`. `amdfwtk.dll` is a copy of the payload named after AMD's firmware toolkit.
3. it stages the driver from the archive. in the zip the file is `dxinput.sys` and once installed it loads as `BiosToolCommonDriver.sys`. it's a real AMD signed driver and it isn't on [Microsoft's vulnerable driver blocklist](https://learn.microsoft.com/en-us/windows/security/application-security/application-control/app-control-for-business/design/microsoft-recommended-driver-block-rules). it creates a device object without `FILE_DEVICE_SECURE_OPEN`, so the DACL is never enforced through the symbolic link.
4. using the driver's physical read and write primitives (`0x222034` VA to PA, `0x22202C` read, `0x222030` write), the payload spawns `cmd.exe` suspended, overwrites its `_EPROCESS.Token` with lsass's SYSTEM token, unlinks it from `ActiveProcessLinks` and `SessionProcessLinks`, and resumes it. the shell is alive, runs as SYSTEM, and `pslist` cannot see it.
5. it walks `PsLoadedModuleList` until it finds `SysmonDrv`, locates that driver's entry in `PspCreateProcessNotifyRoutine`, and zeroes the slot. sysmon's EID 1 stops. EID 3, 8 and 11 continue.



### The questions


### 1. The ZIP

> The victim ran a binary out of an archive he downloaded. Windows recorded where it came from in a stream on the downloaded file. Give the full URL recorded as the referrer.

Windows writes a `Zone.Identifier` alternate data stream on downloaded files. On a small archive the stream stays resident in the MFT record, and it survives in memory because the file was recently written and extracted.


```
https://scene404.to/releases/gta6-pc-b2026
```

The proper way: 

find the archive's `FILE` record, pull the resident `$DATA` attributes, read the `Zone.Identifier` stream.

### 2. The DLL that isn't on any module list

> The archive's signed executable is not the payload: it loads a DLL from its own directory ahead of the System32 copy, because of the DLL search order. The host process has exited, so that DLL is in no module list, but its PE header still survives in the raw image. Recover it and give the TimeDateStamp field of its COFF file header, in hex.

This one took a few attempts to design because the obvious answers were bad.

imphash is not recoverable. `windows.dumpfiles` returns nothing useful for the extracted files, and the payload is not contiguous in RAM. the implied image bases disagree across probes.

The three imported function names are greppable by frequency. Our three show up 20 or 21 times each. The 41 decoy `Snmp*` names from the real `System32\snmpapi.dll` appear twice each, so `sort | uniq -c | head -3` hands you the answer. The order is also contradictory between tools.

The PE header survives. There are four intact copies in the image, and all four agree on the COFF `TimeDateStamp`:

```
0x6b19513d
```

The solve is a scan for `MZ`, a read of `e_lfanew`, a check for `PE\0\0`, then the COFF timestamp. A short Python pass over an mmap is enough.

### 3. The name it used to have

> The executable the user ran was renamed to look like part of the game. Its own PE version resource still names the original product. Give the OriginalFilename recorded in that resource.

`validator.exe` is `bginfo.exe` with a new name. The rename leaves the `.rsrc` section alone, so the version resource still says:

```
OriginalFilename    BGInfo.exe
```

Carve the PE out of the page cache and parse `.rsrc` into `VS_VERSIONINFO`. tho if you're in a hurry, `strings -el` around `OriginalFilename` gets you there too.

### 4. The LOLBin stage

> The elevated stage was launched through a signed Windows binary used as a LOLBin, and its command line is still recoverable. Give the host image name, the DLL, and the export it invoked, in the form host.exe,module.dll,Export

The elevated stage stays alive waiting on the shell, so its PEB is still in memory. `windows.cmdline` gives you:

```
rundll32.exe C:\ProgramData\AMD\calib\amdfwtk.dll,AMDFirmwareInit
```

The answer:

```
rundll32.exe,amdfwtk.dll,AMDFirmwareInit
```

Some of the command line survives as a string, so a solver can recover two of the three parts. The host has to be inferred.

### 5. The bit that wasn't enforced

> The driver's device object is created without a characteristics flag that would make Windows enforce its DACL on opens performed through the device's symbolic link. Name that missing flag (symbolic name or its value).

`windows.driverscan` gives you the driver object. Walk to the device object and read `_DEVICE_OBJECT.Characteristics`. The bit that should be set:

```
FILE_DEVICE_SECURE_OPEN      (0x100)
```

Without it, the security descriptor isn't applied to opens through the symbolic link. Anyone who can open the link can send the device IOCTLs. The answer accepts the name or the value.  

### 6. The process that isn't in the list

> One running process is absent from the active process list. Give the virtual address of its _EPROCESS structure.

The usual DKOM check:

```
vol -f memory.raw windows.pslist
vol -f memory.raw windows.psscan
```

`pslist` walks `ActiveProcessLinks`. `psscan` scans pool memory for `_EPROCESS` structures by tag (`Proc`). The hidden `cmd.exe` appears in the second and not the first. `psxview` makes it plain: `psscan=True`, `pslist=False`.

The address:

```
0xffff9387c9f330c0        (or 0x9387c9f330c0, vol's 48 bit print)
```

I accepted both.

### 7. Whose token is that?

> The hidden process does not run under the token it was created with; its primary token was replaced. Which process's token does it now hold?

`_EPROCESS.Token` sits at offset `0x248` in this build and is an `_EX_FAST_REF`. The object pointer is `value & ~0xF`. the low bits are a reference count. The build copies lsass's raw value into the suspended child, so the low bits can differ while the object is the same.

Compare the hidden process's token object with every visible process and exactly one match comes back:

```
lsass.exe
```

Lots of processes run as SYSTEM. This question is about the token object itself as the hidden process and lsass hold the same `_TOKEN`. 

### 8. The device object 

> That driver is validly vendor-signed and is not on any blocklist, so where it lives is not evidence. It creates exactly one device object; no plugin prints it. Give the kernel virtual address of that DEVICE_OBJECT and the kernel virtual address of its security descriptor, separated by an underscore.

`driverscan` prints the driver object, not its device.

```
_DRIVER_OBJECT.DeviceObject           +0x8
_DEVICE_OBJECT.SecurityDescriptor     +0x110
```

No stock plugin gives you these. Check the back-pointer (`device.DriverObject == driver`) so you don't follow a bad walk. The answer:

```
0xffff9387c9217e10_0xffffdf0ba64fe660
```

48 bit forms are accepted too. 

### 9. The IOCTL that writes physical memory

> Which IOCTL in that driver performs the physical memory write used for the token swap? Give it in hex.

Finally some real rev. Dump the driver out of memory, open it in IDA or Ghidra, find the dispatch entry for `IRP_MJ_DEVICE_CONTROL`, and read the switch. Three primitives are exposed:

```
0x222034    virtual -> physical
0x22202C    physical read
0x222030    physical write
```

The answer:

```
0x222030
```

The handlers are small, and the `0x1008` byte buffers make them easy to spot.

### 10. The eight bytes that matter

> The overwrite of the hidden process was performed through the driver's physical-memory primitive, so its virtual address had to be translated first. Give the physical address of the exact 8 bytes that were overwritten.

The eight bytes are the hidden process's `_EPROCESS.Token` field, `EPROCESS + 0x248`. The driver writes physical memory, so translate the kernel VA through the page tables first, using the DTB from `windows.info`.

```
VA   0xffff9387c9f330c0 + 0x248
PA   0x31657308
```

Answer:

```
0x31657308
```

A small page table parser is enough: PML4, PDPT, PD, PT, mask the physical bits, add the page offset. This is also the question that shows the write happened at that address.

### 11. The hole in the callback array

> Process-creation events stop partway through the incident even though the monitoring driver is still loaded and running. The attacker removed a notify routine by clearing one slot in a kernel callback array. Give the index of that now-empty slot.

In this Kernel build, `PspCreateProcessNotifyRoutine` is at RVA `0xf06000`. It holds 64 qwords. Read them:

```
volshell -f memory.raw -s symbols
>>> dq 0xf80196706000 0x200
```

`0x200` bytes is 64 qwords. The base is `kernel_base + 0xf06000`. On this capture the kernel base is `0xf80195800000`.

The array is dense on a clean boot: slots 0-12 are filled. In the capture:

```
0..4    live
5       zero
6..12   live
13..63  zero
```

Slot 5 is the only zero with live entries on both sides. The zeros from 13 to 63 are unused capacity, it isn't related to removals. Answer:

```
5
```

How do we cross cross check:

each live entry decodes to `EX_CALLBACK_ROUTINE_BLOCK | ArrayNumber`, and the function pointer is at `block + 8`. Map those functions to modules through `PsLoadedModuleList`. `SysmonDrv.sys` is loaded, and no slot points into it. The missing entry was Sysmon's, and the only hole is 5.

Two things about this question.

`windows.callbacks` shows the surviving callbacks and the module each belongs to. It filters out empty entries (`if callback.Callback != 0`) and has no index column. It tells you Sysmon is missing, not that the answer is 5. You get the index by reading the array.

## Final 

| # | Artifact | Answer |
|---|----------|--------|
| 1 | MOTW `Zone.Identifier` referrer | `https://scene404.to/releases/gta6-pc-b2026` |
| 2 | payload DLL COFF `TimeDateStamp` | `0x6b19513d` |
| 3 | host PE `OriginalFilename` | `BGInfo.exe` |
| 4 | elevated stage command line | `rundll32.exe,amdfwtk.dll,AMDFirmwareInit` |
| 5 | missing device characteristic | `FILE_DEVICE_SECURE_OPEN` / `0x100` |
| 6 | hidden process `_EPROCESS` | `0xffff9387c9f330c0` |
| 7 | token source process | `lsass.exe` |
| 8 | device object + security descriptor | `0xffff9387c9217e10_0xffffdf0ba64fe660` |
| 9 | physical-write IOCTL | `0x222030` |
| 10 | physical address of the token write | `0x31657308` |
| 11 | empty callback slot | `5` |



```
nite{4ll_y0u_h4d_7o_w45_g37_0n_7h3_d4mn_7r41n_CJ}
```
