<p align="center">
  <a href="https://orionis-framework.com/">
    <img src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/orionis.jpg" width="100%" alt="Orionis Framework — Cosmo reaches for a shooting star" />
  </a>
</p>

<p align="center">
  <strong>Orionis Realtime for JavaScript and TypeScript</strong><br />
  Call Hub methods, listen for events and stream data over a single WebSocket.
</p>

<p align="center">
  <a href="#installation"><strong>Get started</strong></a> &nbsp;&nbsp;
  <a href="#typescript"><strong>TypeScript</strong></a> &nbsp;&nbsp;
  <a href="#public-api"><strong>API</strong></a> &nbsp;&nbsp;
  <a href="https://docs.orionis-framework.com/en/realtime/javascript-client/"><strong>Documentation</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/realtime-client/blob/master/README.es.md"><strong>En español</strong></a> &nbsp;&nbsp;
  <a href="https://github.com/orionis-framework/framework"><strong>Framework</strong></a>
</p>

<p align="center">
  <a href="https://github.com/orionis-framework/realtime-client/releases"><img src="https://img.shields.io/github/package-json/v/orionis-framework/realtime-client?label=Client&amp;style=flat-square&amp;labelColor=152746&amp;color=007b91" alt="Client version" /></a>
  <a href="#typescript"><img src="https://img.shields.io/badge/TypeScript-TS%20%2F%20TSX-26659a?style=flat-square&amp;labelColor=152746&amp;logo=typescript&amp;logoColor=white" alt="TypeScript declarations included" /></a>
  <a href="https://github.com/orionis-framework/realtime-client/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/orionis-framework/realtime-client/ci.yml?branch=master&amp;label=Tests&amp;style=flat-square&amp;labelColor=152746" alt="Test suite on master" /></a>
  <a href="https://github.com/orionis-framework/realtime-client/blob/master/LICENSE"><img src="https://img.shields.io/badge/License-MIT-ffce54?style=flat-square&amp;labelColor=152746" alt="MIT license" /></a>
</p>

## Installation

Use a modern browser or Node.js 22+ with native `WebSocket`, `AbortController` and `TextEncoder`. The client ships as an ES module with built-in types and zero runtime dependencies.

Download the [1.1.0 package](https://github.com/orionis-framework/realtime-client/releases/download/v1.1.0/orionis-framework-realtime-client-1.1.0.tgz) to your project directory and verify its SHA-256 digest against [SHA256SUMS.txt](https://github.com/orionis-framework/realtime-client/releases/download/v1.1.0/SHA256SUMS.txt). Install the downloaded file from that directory.

```bash
npm install ./orionis-framework-realtime-client-1.1.0.tgz
```

Keep the archive at the same relative path for future installs, including CI. This works with [npm 12's default settings](https://docs.npmjs.com/cli/v12/using-npm/config/#allow-remote). Installing by package name alone currently selects an older version from the registry.

Connect to an Orionis JSON Hub registered with `Route.hub(..., protocol="json")`. The client speaks **Realtime v1** and is tested against [Orionis Framework 1.24.0](https://github.com/orionis-framework/framework/tree/v1.24.0/orionis/realtime) on Granian ASGI and RSGI.

## Send your first message

Set up the [chat Hub and route](https://docs.orionis-framework.com/en/realtime/chat/) and run this example in your frontend on the same origin. Use a bundler or follow the [direct browser import](#direct-browser-import) instructions. The Hub joins the connection to the `lobby` room during `onConnect()` and sends each message to everyone in the room.

```javascript
import { RealtimeClient } from "@orionis-framework/realtime-client";

const client = new RealtimeClient("/realtime/chat/lobby");
const unsubscribe = client.on("message", ([message]) => {
    console.log(message.author, message.text);
});

try {
    await client.connect();
    const delivery = await client.invoke("publish", [
        { author: "Ada", text: "Hello, lobby!" },
    ]);
    console.log(delivery.delivered, delivery.failed);
} finally {
    unsubscribe();
    await client.dispose();
}
```

The `message` event carries the chat text. The result of `publish` counts transport deliveries. A timeout can occur after the server has already sent the message, so retrying automatically can create duplicates.

## TypeScript

Describe the same Hub in `chat.ts`. `RealtimeClient<ChatHub>` checks method and event names, infers the payload of `message` and returns a typed acknowledgement from `publish`. The package includes `index.d.ts`, so both `.ts` and `.tsx` files use the same import as JavaScript.

```ts
import { RealtimeClient } from "@orionis-framework/realtime-client";

type Draft = { author: string; text: string };
type Message = Draft & { room: string; sender: string };
type Delivery = { delivered: number; failed: number };

type ChatHub = {
    methods: { publish: { args: [message: Draft]; result: Delivery } };
    events: { message: [message: Message] };
};

export const chat = new RealtimeClient<ChatHub>("/realtime/chat/lobby");

export async function send(message: Draft) {
    await chat.connect();
    const { delivered, failed } = await chat.invoke("publish", [message]);
    return { delivered, failed };
}
```

Each contract section is optional. A declared section checks the names you list. Omitted sections keep the dynamic JSON API, as does `new RealtimeClient(url)`. Validate untrusted data at runtime.

| Section | Example entry | Client call |
| --- | --- | --- |
| `methods` | `publish: { args: [Draft]; result: Delivery }` | `invoke("publish", [draft])` |
| `streams` | `updates: { args: [number]; item: number }` | `stream("updates", [3])` |
| `events` | `message: [Message]` | `on("message", ([message]) => …)` |
| `handlers` | `confirmAction: { args: [string]; result: boolean }` | `handle("confirmAction", ([id]) => …)` |

Declare named arguments with `kwargs: { room: string }` or `kwargs?: { room: string }` on a method or stream. For a call with only required named arguments, pass an empty positional array, as in `client.invoke("count", [], { kwargs: { room: "lobby" } })`.

### React and TSX

In a React project, subscribe from `LatestMessage.tsx`. The effect returns the unsubscribe function, so React removes this listener when the component unmounts.

```tsx
import { useEffect, useState } from "react";
import { chat } from "./chat.js";

export function LatestMessage() {
    const [latest, setLatest] = useState("");

    useEffect(() => {
        return chat.on("message", ([message]) => {
            setLatest(message.author + ": " + message.text);
        });
    }, []);

    return <output>{latest}</output>;
}
```

The application owns the shared connection. Call `await chat.connect()` when entering the room to receive messages before sending one. Use `await chat.stop()` when leaving and `await chat.dispose()` when the application is finished with the client.

## Browser setup

### Direct browser import

Copy `node_modules/@orionis-framework/realtime-client/orionis-realtime.js` into your application's served asset directory and import it from another module or `<script type="module">`. Adjust the import URL to match that location. A browser must load these files over HTTP(S).

When serving both files from the same directory, replace the package import with this relative path.

```javascript
import { RealtimeClient } from "./orionis-realtime.js";
```

### Browser origins

Orionis accepts a browser connection from the same origin by default. If the page and Hub use different ports or hosts, add the **page's HTTP(S) origin** to the Orionis application's `.env`. For a page served by Vite at `http://localhost:5173` and a Hub at `ws://localhost:8000/realtime`, use

```dotenv
CORS_ALLOW_ORIGINS="list:['http://localhost:5173']"
```

Keep the application's other trusted origins and restart Orionis. Use the exact scheme, hostname and port, without a path. `localhost` and `127.0.0.1` are distinct hosts. The server checks the WebSocket upgrade before invoking the Hub. A Node.js connection without an `Origin` header can succeed even when a browser is rejected with HTTP 403.

## Public API

| API | Behavior |
| --- | --- |
| `new RealtimeClient(url, options?)` | Accepts a URL string, a `URL`, or an asynchronous URL factory. |
| `connect(): Promise<void>` | Idempotent; resolves after a valid Realtime `ready` message, not merely WebSocket open. |
| `stop(): Promise<void>` | Stops transport and reconnect attempts; `connect()` can restart it. |
| `dispose(): Promise<void>` | Permanent shutdown. This instance cannot reconnect afterward. |
| `state` | `idle`, `connecting`, `connected`, `reconnecting`, `stopping`, or `disposed`. |
| `connectionId` | The server ID while connected; otherwise `null`. |
| `invoke(target, args?, options?)` | Returns a promise for a JSON result. Requires connected state. |
| `stream(target, args?, options?)` | Immediately starts a stream and returns its asynchronous iterator. |
| `on(target, handler)` | Receives an argument **array** for an event; returns an unsubscribe function. |
| `handle(target, handler)` | Registers one server-callable handler per target; returns an unsubscribe function. Duplicate registrations fail. |
| `onState(handler)` | Receives `{ state, previous, attempt }`; returns unsubscribe. |
| `onError(handler)` | Observes normalized `RealtimeError` instances; returns unsubscribe. |

`invoke` and `stream` take positional `args` and options `{ kwargs, timeoutMs, serverTimeout, signal }`. `kwargs` is a JSON object. Use public Python identifiers of up to 128 Unicode code points for `invoke`, `stream`, `on` and `handle`. Names such as `café` and `new_message` work. Leading underscores, dots, spaces and hyphens are rejected locally. Use the exact target or alias exposed by your Hub.

Local `timeoutMs` is a total deadline in **milliseconds**, defaulting to `invocationTimeoutMs`; `0` disables it. Optional `serverTimeout` is sent as the protocol's `timeout` in **seconds** and must satisfy server policy. Omitting it leaves that policy in control. These are independent deadlines.

The framework does not impose a default execution deadline on streams, but the client's local default still applies. For a long-lived feed, use `client.stream("updates", [], { timeoutMs: 0 })` and cancel it when no longer needed. Supplying `serverTimeout` sets a total server deadline, including streaming; it is not an inactivity timeout.

Invalid inputs produce `TypeError`. An invocation rejects its promise; eager stream setup can throw immediately. Subscribe to `onError` for transport/protocol and callback errors; this observer does not replace catching individual operation failures.

In a browser, relative URLs resolve against the current page. HTTP(S) URLs are normalized to WS(S). URL credentials and fragments are rejected. Connection and URL-factory failures reject `connect()` with `ConnectionError` and retain the original failure as its cause.

## Consuming a stream

Set up the [FeedHub example](https://docs.orionis-framework.com/en/realtime/protocol-and-streaming/) providing `/realtime/feed` and `updates(count)`:

```javascript
import { RealtimeClient } from "./orionis-realtime.js";

const url = new URL("/realtime/feed", location.href);
url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
const client = new RealtimeClient(url);

try {
    await client.connect();

    const updates = client.stream("updates", [3], {
        timeoutMs: 15000,
        serverTimeout: 10,
    });
    for await (const value of updates) {
        console.log("Update:", value); // 0, 1, 2.
    }
} finally {
    await client.dispose();
}
```

A stream is **eager**: creation registers/sends the invocation before the first `next()`. Consume it or cancel it. Use only one outstanding `next()`; concurrent reads are unsupported. A `break` in `for await` calls `return()` and cancels the remote invocation. Explicit `stream.cancel(reason)` also cancels; the reason remains local as the error cause.

If a producer fails after yielding items, the iterator delivers the buffered items in order and then rejects with `RemoteError`. Cancelling a stream, calling `return()` or throwing into it discards unread items, even after server completion. No late cancellation is sent to the server.

Stream buffers have item and byte limits. Slow consumers can receive `LimitError`; the client does not grow an unbounded result queue or request replay after reconnection.

For cancellation of a normal call while connected:

```javascript
const controller = new AbortController();
const pending = client.invoke(
    "publish",
    [{ author: "Ada", text: "A cancellable operation" }],
    { signal: controller.signal, timeoutMs: 10000 },
);
controller.abort("The user cancelled");

try {
    await pending;
} catch (error) {
    console.log(error.code); // aborted.
}
```

Cancellation requests cannot undo side effects already completed on the server.

## Handling a call from the server

The [ConfirmationHub example](https://docs.orionis-framework.com/en/realtime/protocol-and-streaming/) calls `confirmAction` on one client. Register the handler before connecting:

```javascript
const removeConfirmation = client.handle(
    "confirmAction",
    ([payload], { signal, connectionId }) => {
        console.log("Server call on:", connectionId);
        if (signal.aborted) return false;
        return window.confirm(String(payload.question));
    },
);
```

Handlers receive an argument array plus `{ signal, connectionId }`. They can return a JSON value or a promise; `undefined` becomes `null`. Async handlers should honor `signal` when they perform cancellable work. Replace the simple confirmation dialog with your application's UI as needed. Unregister with `removeConfirmation()`.

Event handlers registered with `on` return no result. Event and server-call handlers share the global `maxConcurrentHandlers` budget across connections and are bounded by `callbackTimeoutMs`. A deadline aborts the callback and, for server calls, sends an error response promptly. An application promise that ignores cancellation retains its admission slot until it actually settles. JavaScript cannot forcibly terminate that work.

At most 1024 event, method, state, and error subscriptions can be registered together. Unsubscribe when removing a component to release its registration budget.

Promise-returning `onState` and `onError` observers admit one in-flight call per registered function and at most 1024 unfinished observer promises per client. Notifications arriving while the function is pending or that global budget is full are skipped, rather than queued. Unsubscribing does not release an unfinished promise's slot before it settles. Keep observers brief; error-observer failures are contained.

## Connection options and defaults

All timing options below are milliseconds:

| Option | Default |
| --- | --- |
| `protocols` | `[]`; WebSocket subprotocols, not a codec selector. |
| `webSocketFactory` | Native `WebSocket`; synchronous `(url, protocols) => socket`. |
| `connectTimeoutMs` | `10000` |
| `closeTimeoutMs` | `1000` |
| `invocationTimeoutMs` | `30000`; `0` disables the local deadline. |
| `callbackTimeoutMs` | `30000` |
| `heartbeatIntervalMs` | `30000`; `0` disables heartbeat. |
| `heartbeatTimeoutMs` | `10000` |
| `sendTimeoutMs` | `10000` |
| `maxPendingInvocations` | `128` |
| `maxConcurrentHandlers` | `32` |
| `maxMessageBytes` | `1048576` |
| `maxQueuedBytes` | `2097152` |
| `maxBufferedAmount` | `262144` |
| `maxStreamBufferItems` | `64` |
| `maxStreamBufferBytes` | `1048576` |
| `maxJsonDepth` | `64` |
| `maxJsonNodes` | `100000` |
| `reconnect.enabled` | `true` |
| `reconnect.maxAttempts` | `10` |
| `reconnect.initialDelayMs` | `500` |
| `reconnect.maxDelayMs` | `30000` |
| `reconnect.factor` | `2` |
| `reconnect.jitter` | `0.2` |

A URL factory receives `{ attempt, signal }`; initial connection is attempt `0`, first reconnect is `1`. It may return a URL asynchronously so your application can resolve fresh connection details. `webSocketFactory` is separate and synchronous, for compatible transports in tests or other environments.

URL factories also have a fixed budget of 32 actually unfinished callbacks per client, across connection generations. A factory that ignores cancellation retains its slot until settlement. At capacity, another attempt fails with `connect_failed` and a `LimitError` cause without calling the factory; configured retry limits still apply.

Numeric budgets and millisecond deadlines are safe positive integers, except `invocationTimeoutMs`, `heartbeatIntervalMs`, and `maxBufferedAmount`, which allow zero. Timer delays cannot exceed `2147483647` milliseconds. Reconnect attempts and initial delay allow zero, `factor` is at least `1`, and `jitter` ranges from `0` to `1`; maximum delay must be at least the initial delay. Subprotocols are limited to 64 unique valid WebSocket tokens. Invocations accept at most 64 positional and 64 named arguments. Unknown option names are rejected.

Reconnection restores the **transport only**. Pending calls and streams fail on disconnect. The new connection runs the Hub lifecycle again. Restore application state explicitly. The client never replays invocations or group membership.

After a WebSocket error the client waits up to `closeTimeoutMs` for a close code to determine the retry policy. It ignores late messages and suspends transport timers during this interval. New operations on the failed connection reject with `not_connected`.

For a WebSocket close event, the client retries codes `1001`, `1006`, `1011`, `1012`, `1013`, and `1014` when reconnection is enabled. An observed policy close (`1008`), normal close (`1000`), or private close code (`4xxx`) leaves the client idle. If a Hub rejects the HTTP upgrade with `403`, the browser can report `1006` and hide the HTTP status. The client then retries as it would for another abnormal closure. A malformed protocol message ends the connection with `4002`. `stop()` and `dispose()` also stop reconnection.

Initial URL, handshake, and transport failures are eligible for retry. After a transport `error`, the client waits up to `closeTimeoutMs` for the close code before treating the error as retryable. `reconnect.maxAttempts` counts retries after the initial attempt. With a limit of `2`, a repeatedly rejected handshake can make three attempts (`0`, `1`, `2`) before `connect()` rejects. The original promise stays pending during retries and resolves on `ready`, which resets the retry count.

Close details also depend on the server transport. Orionis's RSGI adapter does not expose custom outgoing WebSocket close codes or reasons, so a server-initiated closure may appear as normal code `1000`. The client cannot infer a restart or policy reason from that code and does not retry it automatically. ASGI supports explicit close details. After an idle nonrecoverable close, an application can choose a later explicit `connect()` using its own state and access policy.

Browser WebSocket cannot add arbitrary HTTP authentication headers. Subprotocols are not an authorization mechanism. Configure access in your application's server handshake and Hub operations.

The Realtime protocol has no login, token-refresh, or session-expiry message. Orionis captures the handshake authentication context and forks it for each invocation. Application code must enforce any credential expiry or revocation policy; an expired credential does not itself guarantee a socket close. An RPC can fail with `RemoteError` codes `unauthorized` or `forbidden` while the transport remains connected. Refresh credentials through your application's authentication flow, then explicitly reconnect if a new handshake identity is needed. A URL factory can resolve fresh connection details on each attempt; never log credentials or embed long-lived secrets in URLs.

### Groups and event subscriptions

`on` registers a local event listener; its unsubscribe function removes that listener only. Orionis has no built-in `subscribe`, `join`, or `leave` wire message. Group membership belongs to the Hub's `onConnect` hook or application-defined `@remote` methods using `self.groups.join(...)` and `self.groups.leave(...)`. Invoke those methods only if your Hub exposes them. Register listeners before invoking a joining method so early events can be received. Membership is scoped to the Hub and connection, is removed on disconnect, and is not replayed by this client. The built-in manager is worker-local; multi-worker delivery requires the server deployment to account for that boundary.

## Errors and JSON boundaries

Named exports: `RealtimeError`, `ConnectionError`, `ProtocolError`, `RemoteError`, `TimeoutError`, `AbortError`, and `LimitError`.

- `RemoteError` preserves the public `code` and `message`. Orionis can return application codes longer than 64 characters. The 64-character limit applies to client callback errors sent to the server.
- Local operation timeout, abort, protocol, and resource-limit codes are `timeout`, `aborted`, `protocol_error`, and `limit_exceeded`. A send queue deadline uses `send_timeout`; concurrent stream reads use `concurrent_next`.
- Connection errors include `connection_lost`, `not_connected`, `connect_failed`, `connect_timeout`, `heartbeat_timeout`, `send_failed`, `stopped`, and `disposed`.
- Ordinary application-handler errors normalize to `callback_error`; existing `RealtimeError` codes are preserved. Error-observer failures are isolated.

Only plain JSON data is supported. Cycles, getters, nonfinite numbers, `undefined`, `bigint`, `Date`, and other nonplain objects are rejected rather than silently coerced. Special JSON keys such as `__proto__` and `constructor` remain inert data. Incoming messages are bounded and validated; malformed protocol frames end the connection rather than being treated as successful results.

`maxMessageBytes` measures each original UTF-8 frame. The default of 1 MiB matches `REALTIME_MAX_MESSAGE_SIZE`. The client's 128 pending calls and the server's 16 concurrent invocations per connection are independent defaults. Account for `busy` when scheduling concurrent work.

Strings and object keys must contain well-formed Unicode. Lone UTF-16 surrogates are rejected locally with `TypeError`. Valid surrogate pairs, including emoji, remain supported. Invalid callback results produce an error completion without disconnecting unrelated calls.

JSON numbers use JavaScript `Number`. Integer identifiers outside the safe range `±Number.MAX_SAFE_INTEGER` can lose precision during parsing; represent such identifiers as strings in your application protocol. `BigInt` is not serialized automatically.

Type declarations describe JSON results; they do not replace server-side validation or prove that an arbitrary remote result has your application's shape.

## Development

Start in the repository root. `orionis-realtime.js` is the standalone module, `index.d.ts` contains the public types and `scripts/test-package.mjs` checks the actual archive.

```bash
npm ci
npm run check
```

The checks cover JavaScript syntax, client behavior, native WebSocket interoperability, and positive and negative TypeScript consumers. They also create a real tarball, check its exact contents and npm SHA-512 integrity, install it offline in an isolated consumer, and verify imports and declarations. No build or custom integrity manifest is needed. Tests and development dependencies are excluded from the package.

Use `npm run test:coverage` for runtime coverage. CI runs the validation through `npm pack --dry-run` on Node.js 22 and 24, on Windows and Linux. When changing the API, update both guides and the `test/types.ts` and `test/consumer.tsx` examples. Both compile with NodeNext and Bundler resolution.

### Real framework integration

`npm run test:integration` starts local Orionis servers with real Hub operations and WebSocket transports. It uses Python 3.14+ from `../framework/.venv` by default. Set `ORIONIS_FRAMEWORK_PATH` to the checkout or `site-packages` directory containing `orionis`, and `ORIONIS_PYTHON` to the interpreter path to choose a different installation. The worker checks the runtime path. Set `ORIONIS_FRAMEWORK_VERSION` to require an exact version. Missing prerequisites or mismatches fail the suite.

```bash
npm run check:release
```

This checks the npm archive and runs server integration tests. CI exercises the pinned framework source on Node.js 22 and 24 and repeats the integration tests against the published PyPI wheel on Node.js 24. Python and Orionis are only needed for integration tests.

### Release artifacts

After `npm run check:release` passes, `npm pack` creates the installable archive. The `prepack` hook repeats the local package checks. Attach the tested archive and `SHA256SUMS.txt` to the matching [GitHub release](https://github.com/orionis-framework/realtime-client/releases). Publishing that same archive to npm is a separate manual step.

## Contributing

<a href="https://orionis-framework.com/en/cosmo/"><img align="right" width="78" src="https://raw.githubusercontent.com/orionis-framework/.github/main/profile/assets/cosmo-wave.webp" alt="Meet Cosmo, the Orionis mascot" /></a>

Share an idea in [Discussions](https://github.com/orgs/orionis-framework/discussions) or [report a bug](https://github.com/orionis-framework/realtime-client/issues) with a minimal reproduction, the client and framework versions, and the browser or Node.js version.

[Changelog](https://github.com/orionis-framework/realtime-client/blob/master/CHANGELOG.md) · [Framework](https://github.com/orionis-framework/framework) · [Documentation](https://docs.orionis-framework.com/en/realtime/) · [Sponsor Orionis](https://github.com/sponsors/rmunate)

---

<p align="center">
  Created and maintained by <a href="https://github.com/rmunate">Raúl Mauricio Uñate Castro</a><br />
  Released under the <a href="https://github.com/orionis-framework/realtime-client/blob/master/LICENSE">MIT license</a>.
</p>
