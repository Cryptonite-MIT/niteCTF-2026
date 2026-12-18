## rosetta iii

**Flag**: `nite{HaldenbrookExfil2026C2KeyData!!!_/etc/resolver/haldenbrook.internal_192.168.72.100:4444_1796834660_com.apple.diagnosticd}`

**Author(s)**: `pin3apple07`

**Description**:

> The automount exploit delivered a second application bundle alongside the encryption payload. Once executed, the implant performed reconnaissance, exfiltrated encrypted data, established persistence and hijacked DNS resolution, but not every persistence mechanism on the system is what it appears to be. Reverse engineer this and analyze. Find:
>
> - AES key used to encrypt exfiltrated data
> - Full path of the file used to hijack DNS resolution
> - Exfiltration endpoint (IP:port)
> - Actual creation time of the timestompped app bundle
> - LaunchAgent label of the decoy persistence mechanism
>
> Flag format: nite{key_SOME/EXAMPLE/Path/1_IP:port_epoch_decoyLabel}
>
> Example: nite{SomeExfilKeyHere1234567890!!_/x/y/z_10.0.0.1:1337_1700000000_coom.aapl.fakeservice}
