## opalfs

TLDR -
`UAF` into `ret2bpf`.

### Bug

`opalfs` keeps pending flushes in rbtree, where each node
caches the furthest end of its subtree. it only
walks **one** child when recomputing that value, so once a node has two children
the cached maximum can be too small. A `PUNCH` query uses that maximum to
prune subtrees, stale value makes it free extnet whose
delayed flush is still queued. if flush happens it runs on
freed mem.

- **KASLR leask** free some extents so that `seq_operations` objects reclaim some chnks.
   flush now reads the reclaimed memory and stats gives us the leak
   leaking `seq_operations` ptrs. Majority-voting gives
   kbase

-  **ret2bpf.** Reclaim a freed extent with `opalfs_extent` whose
   `policy` field points at our fake `bpf_prog`. The delayed flush calls the prog
   through `__bpf_prog_run512` which passes
   kCFI because it is the correct function type at correct call.bpf pl walks `init_task`, finds our process by `comm`,
   and modify creds for `init_cred`.

check ../exploit.c for the code. (code is horribly written srry)
