## Kvyam 

- L0 -> L1 (modified kvm) -> L2 (player shell)
- L1 is a modified KVM hypervisor, it has it own private page allocator and separate EPT subtree for a "scratch" GPA window. 
- Two hypercalls are exposed to L2 :
    `RESET_SCRATCH` -> 0x4B560002
    `ALLOC_BUFFER` -> 0x4B560003
- L1 flag lives at L1 physical page 0x20000000
- Page is not mapped to L2, so player cannot read it directly. 
- `RESET_SCRATCH` returns th scratch EPT table page to L1's private allocator.
- It does no clear scratch region's EPT parent entry, it still points to the freed page. Even when the page is free, the scratch window is still walkable. 
- `ALLOC_BUFFER` will allocate page from the private allocator and zeroes it. 
- After calling `RESET_SCRATCH` we can call `ALLOC_BUFFER` that turns that freed page into a writable buffer. 
- Then we can forge an EPT leaf for L1 flag page. The scratch walk will resolve the L1 flag page. Then we can read scratch GPA and get the flag. 

### Run solve

Kernel module: 

[Solve script](solve.c)

Remote: 

```
python3 solve.py HOST PORT --ssl
```

