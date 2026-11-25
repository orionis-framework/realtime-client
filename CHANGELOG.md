# Changelog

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
