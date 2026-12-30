# Changelog

## 1.1.0

- Describe a Hub with `RealtimeClient<Hub>` to check method names, positional and keyword arguments, results, stream items, events and client callbacks in TypeScript. Each section is optional. Existing JavaScript and untyped Hub calls keep their behavior.
- Use the bundled declarations in `.ts` and `.tsx` projects without a separate types package. Test both file types against the installed archive with NodeNext and Bundler resolution.
- Add a typed chat example and a React subscription with cleanup to the English and Spanish guides.

The [GitHub release](https://github.com/orionis-framework/realtime-client/releases/tag/v1.1.0) includes the changes from 1.0.3, an installable archive and its SHA-256 checksum. The JSON v1 wire protocol and runtime dependencies are unchanged.

## 1.0.3

### Orionis Framework 1.24.0

- Verify the JSON v1 contract with both the [framework source](https://github.com/orionis-framework/framework/tree/v1.24.0/orionis/realtime) and the published PyPI wheel. Exercise Granian ASGI and RSGI, typed arguments, broadcast recipients, capacity limits, cancellation and reconnection.
- Document the browser origin policy and check same-origin, explicitly allowed and rejected WebSocket upgrades.
- Deliver buffered stream items before reporting a producer's terminal error. Local cancellation still discards unread items.
- Respect the WebSocket close code after a transport error. Ignore late frames and responses to invocations that have not been sent.
- Measure incoming UTF-8 bytes before parsing, preserve application-defined server error codes and reject WebSocket URLs with empty fragments.
- Validate Hub aliases, event names and client methods as public Python identifiers up to 128 Unicode code points. Invalid names now fail locally with `TypeError`. Use the exact name registered by the Hub.

The public API, JSON protocol version and zero runtime dependencies are unchanged.

## 1.0.2 - 2026-11-24

- Run the Node.js 22 and 24 integration tests against Orionis 1.9.0 on Windows and Linux.
- Clarify in both READMEs when a rejected WebSocket handshake can trigger reconnection. Cover the retry limit with an HTTP 403 from a real Orionis Hub.

## 1.0.1 - 2026-11-14

### Fixed

- Reject lone UTF-16 surrogates in JSON strings and object keys before sending them. Orionis's JSON decoder rejects these values; local validation now prevents an invalid invocation from terminating unrelated calls. Invalid callback results return an error completion instead of disconnecting the transport.
- Discard buffered stream items when `cancel()` or `throw()` is called after a successful server completion. Subsequent reads observe cancellation instead of delivering stale items, without sending a late cancellation to the server.
- Remove an unused callback counter while retaining the global concurrency budget.

### Validation and documentation

- Add regression coverage for Unicode, callback failures, completed-stream cancellation, stream admission/producer errors, and unexpected scalar/stream responses.
- Add real-framework integration through native Node.js WebSocket, the actual Orionis application and Hub runtime, and ASGI/RSGI adapters. The reference is Orionis 1.7.0, commit `1e905f4f103d47c61789d877eba472a5bd97681b`.
- Add `test:integration` and `check:release` development commands and pin the reference framework in CI.
- Clarify authentication boundaries, application-owned groups, long-lived stream deadlines, and Unicode requirements in English and Spanish.

### Compatibility

No public methods, options, exports, or runtime dependencies change. The package remains ESM-only for modern browsers and Node.js 22+. No migration is needed for valid JSON data. Applications supplying malformed UTF-16 must correct their strings and handle the local `TypeError`; those values were already incompatible with the server. Code cancelling a completed stream must no longer expect its buffered items to remain readable.

## 1.0.0 - 2026-10-27

- Stable JSON Realtime v1 client with RPC, events, server callbacks, streams, cancellation, heartbeat, reconnection, TypeScript declarations, and verified npm packaging.
