## Just A V8 Chall

**Flag**: `nite{R3l471v3ly_51mpl3_V8_Ch4ll}`

**Author(s)**: `kmadscientist`

**Description**:

Its just a v8 chall. What more do you want me to say?

The service accepts one base64 encoded JavaScript program per connection. It
runs each connection in its own modified V8 `d8` process, prints `--END--`
after that program, and closes the connection. A program can run for up to
30 seconds. Only one client can connect to an instance at a time; extra
connections while one is active are refused.
The handout includes a patch against V8 commit `640a0311833a578b92ae485a04547815167d2073`.

The service runs as an unprivileged user inside an nsjail sandbox. The flag is
available through the `/readflag` helper inside the sandbox.

To connect locally: `nc 127.0.0.1 31337`. Send one base64 line per connection.

(printf 'print(1+2)' | base64 -w0; printf '\n') | nc 127.0.0.1 31337

