## rosetta ii

**Flag**: `nite{h4ld3nbr00k@proton.me_/tmp/.session_dfa2_.com.apple.mdworker_FEEDFACF}`

**Author(s)**: `pin3apple07`, `bitf1ip`

**Description**:

> The initial analysis has revealed the attack vector.
>
> The forensic image shows signs of file encryption activity and unauthorized persistence. A malicious binary was executed on the system through the compromised automount configuration. Jonathan also reported that a certain ransom note popped on his screen.Find:
>
> - Attacker's email address
> - Path to the file where the AES key the ransomware used was stored temporarily
> - Persistence directory created by the malware
> - Obfuscation key used
>
> Flag format: nite{email_AESkeyfilepath_persistdir_key}
>
> Example: nite{example@attacker.com_SOME/EXAMPLE/Path/3_com.x.y_DEADBEEF}
