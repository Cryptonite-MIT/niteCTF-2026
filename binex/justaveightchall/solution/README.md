## Just A V8 Chall

This is a v8 exploitation chall that is based on `CVE-2025-10891`. I based this challenge largely on what I read in this particular blog post: [https://osec.io/blog/patch-gap-to-mobile-renderer-rce/](https://osec.io/blog/patch-gap-to-mobile-renderer-rce/)

The major difference that the challenge has to the actual cve is that the catch handler offset is truncated to 24 bits instead of 28. This makes it easier to trigger the bug.

The patch for this challenge is rather small, and the commit used to build this challenge is the commit that directly precedes the commit in which `CVE-2025-10891` was patched so identifying the intended bug should not be a difficult task.

The challenge obscures all d8 shell globals aside from `print`, `readline` and `serializeModule` which exposes `WasmSerializeModule`, however, the `readline` global is deleted before the users code gets executed. Hence, only `print` and `serializeModule` are presented to the user.

There is also a `DeserializeWasmModule` runtime function that is not exposed to the user. Hence, the method outlined in the blog post must be utilised to call this runtime function.

Having access to both `WasmSerializeModule` and `DeserializeWasmModule` means that it is possible to write a wasm module, instantiate and call it enough times that it gets optimised and then serialise it into an array. Then overwrite it with our own shellcode and deserialise it back into wasm. And then we can simply create a new instance of the deserialised module and call it to do whatever we want.

The end goal is to somehow execute the `/readflag` binary.

The final javascript payload is present in exploit.js and solve.js can be used to send over the payload to the remote server.

### Flag: `nite{R3l471v3ly_51mpl3_V8_Ch4ll}`
