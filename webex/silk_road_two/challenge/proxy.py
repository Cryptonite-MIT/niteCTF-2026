import asyncio
import os
import time
import urllib.parse
import h11

PROXY_HOST = "0.0.0.0"
PROXY_PORT = int(os.getenv("PROXY_PORT", "8080"))

BACKEND_HOST = os.getenv("BACKEND_HOST", "127.0.0.1")
BACKEND_PORT = int(os.getenv("BACKEND_PORT", "9000"))

MAX_BODY = 1024 * 1024
TIMEOUT = 10

CACHE_TTL = 30

cache = {}

HOP_BY_HOP = frozenset({
    b"content-length",
    b"transfer-encoding",
    b"connection",
    b"trailer",
    b"proxy-connection",
    b"keep-alive",
    b"upgrade",
    b"te",
})


def field_name(raw):
    return raw.strip().lower()


def normalize_target(target):
    path = target

    if b"://" in path:
        scheme_end = path.find(b"://")
        slash = path.find(b"/", scheme_end + 3)
        path = b"/" if slash == -1 else path[slash:]

    path = path.split(b"?", 1)[0]
    path = path.split(b"#", 1)[0]

    try:
        decoded = urllib.parse.unquote(
            path.decode("ascii")
        )
        path = decoded.encode("ascii")
    except (UnicodeDecodeError, UnicodeEncodeError):
        pass

    while b"//" in path:
        path = path.replace(b"//", b"/")

    return path


async def parse_request(reader):
    parser = h11.Connection(
        h11.SERVER,
        max_incomplete_event_size=16384
    )

    method = None
    target = None
    headers = []
    body = bytearray()
    trailers = []

    while True:
        event = parser.next_event()

        if event is h11.NEED_DATA:
            data = await asyncio.wait_for(
                reader.read(4096), TIMEOUT
            )

            if not data:
                raise ConnectionError(
                    "Client disconnected"
                )

            parser.receive_data(data)
            continue

        if isinstance(event, h11.Request):
            method = event.method
            target = event.target
            headers = list(event.headers)

        elif isinstance(event, h11.Data):
            body.extend(event.data)

            if len(body) > MAX_BODY:
                raise ValueError(
                    "Request body too large"
                )

        elif isinstance(event, h11.EndOfMessage):
            trailers = list(event.headers)
            break

        elif event is h11.PAUSED:
            raise ValueError(
                "Unexpected HTTP state"
            )

    return {
        "method": method,
        "target": target,
        "headers": headers,
        "body": bytes(body),
        "trailers": trailers,
    }


def build_forwarding_headers(request):
    fields = []

    for name, value in request["headers"]:
        if field_name(name) not in HOP_BY_HOP:
            fields.append((name, value))

    fields.append((
        b"Content-Length",
        str(len(request["body"])).encode()
    ))

    for name, value in request["trailers"]:
        fields.append((name, value))

    seen = {}

    for name, value in fields:
        key = field_name(name)
        seen[key] = value.strip()

    result = [
        (k, v) for k, v in seen.items()
        if k != b"connection"
    ]

    result.append((b"connection", b"keep-alive"))

    return result


def serialize_request(request):
    method = request["method"]
    target = request["target"]
    body = request["body"]

    fields = build_forwarding_headers(request)

    start_line = (
        method + b" " + target + b" HTTP/1.1\r\n"
    )

    header_bytes = b"".join(
        name + b": " + value + b"\r\n"
        for name, value in fields
    )

    return start_line + header_bytes + b"\r\n" + body


async def read_response(reader):

    while True:
        header_block = await asyncio.wait_for(
            reader.readuntil(b"\r\n\r\n"), TIMEOUT
        )

        if len(header_block) > 65536:
            raise ValueError(
                "Response headers too large"
            )

        lines = header_block[:-4].split(b"\r\n")
        status_line = lines[0]

        if status_line.startswith(b"HTTP/1.1 1"):
            continue

        headers = []
        content_length = None

        for line in lines[1:]:
            name, value = line.split(b":", 1)

            name = name.strip().lower()
            value = value.strip()

            headers.append((name, value))

            if name == b"content-length":
                content_length = int(value)

        if content_length is None:
            raise ValueError(
                "Backend response has no Content-Length"
            )

        if not 0 <= content_length <= 2 * MAX_BODY:
            raise ValueError(
                "Invalid response length"
            )

        body = await asyncio.wait_for(
            reader.readexactly(content_length), TIMEOUT
        )

        return status_line, headers, body


class Upstream:
    def __init__(self):
        self.reader = None
        self.writer = None
        self.lock = asyncio.Lock()

    async def connect(self):
        disconnected = (
            self.reader is None
            or self.writer is None
            or self.writer.is_closing()
            or self.reader.at_eof()
        )

        if disconnected:
            await self.reset()

            self.reader, self.writer = (
                await asyncio.open_connection(
                    BACKEND_HOST,
                    BACKEND_PORT
                )
            )

    async def reset(self):
        if self.writer is not None:
            self.writer.close()
            try:
                await self.writer.wait_closed()
            except Exception:
                pass

        self.reader = None
        self.writer = None

    async def forward(self, request):
        async with self.lock:
            await self.connect()

            data = serialize_request(request)

            try:
                self.writer.write(data)
                await self.writer.drain()

                result = await read_response(
                    self.reader
                )
                return result

            except (
                asyncio.IncompleteReadError,
                ConnectionResetError,
                BrokenPipeError,
                ConnectionError,
                asyncio.TimeoutError
            ):

                await self.reset()
                raise


upstream = Upstream()


def make_response(status, headers, body):
    excluded = {
        b"connection",
        b"content-length",
        b"transfer-encoding",
    }

    forwarded_headers = [
        (name, value)
        for name, value in headers
        if name not in excluded
    ]

    forwarded_headers.append((
        b"content-length",
        str(len(body)).encode()
    ))

    forwarded_headers.append((
        b"connection",
        b"close"
    ))

    result = status + b"\r\n"

    for name, value in forwarded_headers:
        result += name + b": " + value + b"\r\n"

    return result + b"\r\n" + body


def error_response(status, message):
    body = message.encode()

    return make_response(
        f"HTTP/1.1 {status}".encode(),
        [(b"content-type", b"text/plain")],
        body
    )


BLOCKED_PATHS = frozenset({b"/preview"})


def is_blocked(target):
    return normalize_target(target) in BLOCKED_PATHS


def cache_key(target):
    return normalize_target(target)


def cache_get(key):
    entry = cache.get(key)

    if entry is None:
        return None

    stored_at, status, headers, body = entry

    if time.monotonic() - stored_at > CACHE_TTL:
        del cache[key]
        return None

    return status, headers, body


def cache_eligible(method, path, status, headers):
    if method != b"GET":
        return False

    if not path.startswith(b"/view/"):
        return False

    if not status.startswith(b"HTTP/1.1 200"):
        return False

    for name, value in headers:
        if name == b"cache-control":
            if (
                b"no-store" in value
                or b"no-cache" in value
            ):
                return False

        if name == b"content-type":
            if b"text/html" not in value:
                return False

    return True


async def handle_client(reader, writer):
    try:
        request = await parse_request(reader)

        method = request["method"]
        raw_target = request["target"]
        routed_path = normalize_target(raw_target)

        if is_blocked(raw_target):
            result = error_response(
                "403 Forbidden",
                "Internal endpoint blocked"
            )

        elif (
            method == b"GET"
            and routed_path.startswith(b"/view/")
        ):

            key = cache_key(raw_target)
            cached = cache_get(key)

            if cached is not None:
                status, headers, body = cached

                result = make_response(
                    status,
                    headers + [
                        (b"x-cache", b"HIT")
                    ],
                    body
                )

            else:
                status, headers, body = (
                    await upstream.forward(request)
                )

                if cache_eligible(
                    method,
                    routed_path,
                    status,
                    headers
                ):
                    cache[key] = (
                        time.monotonic(),
                        status,
                        headers,
                        body
                    )

                    async with upstream.lock:
                        await upstream.reset()

                result = make_response(
                    status,
                    headers + [
                        (b"x-cache", b"MISS")
                    ],
                    body
                )

        else:

            status, headers, body = (
                await upstream.forward(request)
            )

            result = make_response(
                status, headers, body
            )

        writer.write(result)
        await writer.drain()

    except (h11.RemoteProtocolError, ValueError):

        await upstream.reset()

        writer.write(error_response(
            "400 Bad Request",
            "Invalid HTTP request"
        ))
        await writer.drain()

    except Exception:

        writer.write(error_response(
            "502 Bad Gateway",
            "Gateway error"
        ))
        await writer.drain()

    finally:
        writer.close()
        await writer.wait_closed()


async def main():
    server = await asyncio.start_server(
        handle_client,
        PROXY_HOST,
        PROXY_PORT
    )

    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
