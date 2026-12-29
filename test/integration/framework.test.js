import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access } from "node:fs/promises";
import { request } from "node:http";
import { createServer } from "node:net";
import { delimiter, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { AbortError, ConnectionError, RealtimeClient, RemoteError } from "@orionis-framework/realtime-client";

const root = fileURLToPath(new URL("../../", import.meta.url));
const framework = resolve(process.env.ORIONIS_FRAMEWORK_PATH ?? join(root, "..", "framework"));
const python = process.env.ORIONIS_PYTHON ?? join(framework, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const serverCapacity = 16;
const pageOrigin = "http://localhost:5173";

async function eventually(check, description, timeoutMs = 5000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        if (await check()) return;
        await delay(20);
    }
    assert.fail(typeof description === "function" ? description() : description);
}

async function startServer(context, interfaceName) {
    await access(join(framework, "orionis", "realtime", "runtime.py"));
    // A missing Python/framework environment is an error, never a skipped test.
    const reservation = createServer();
    await new Promise((resolve, reject) => {
        reservation.once("error", reject);
        reservation.listen(0, "127.0.0.1", resolve);
    });
    const port = reservation.address().port;
    await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
    const child = spawn(python, ["-B", join(root, "test/helpers/framework_server.py"), String(port), interfaceName], {
        cwd: root,
        env: {
            ...process.env,
            ORIONIS_FRAMEWORK_PATH: framework,
            CORS_ALLOW_ORIGINS: `list:['${pageOrigin}']`,
            REALTIME_MAX_CONCURRENT_INVOCATIONS: String(serverCapacity),
            PYTHONPATH: [framework, process.env.PYTHONPATH].filter(Boolean).join(delimiter),
            PYTHONIOENCODING: "utf-8",
            PYTHONDONTWRITEBYTECODE: "1",
        },
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
    });
    let output = "";
    let spawnError;
    child.on("error", error => { spawnError = error; });
    for (const stream of [child.stdout, child.stderr]) {
        stream.setEncoding("utf8");
        stream.on("data", chunk => { output = (output + chunk).slice(-16000); });
    }
    const closed = new Promise(resolve => child.once("close", (code, signal) => resolve({ code, signal })));
    context.after(async () => {
        child.stdin.end();
        const forced = setTimeout(() => child.kill(), 10000);
        try {
            const result = await closed;
            assert.equal(result.code, 0, `Server did not shut down cleanly: ${output}`);
        } finally {
            clearTimeout(forced);
        }
    });
    await eventually(async () => {
        if (spawnError) throw spawnError;
        assert.equal(child.exitCode, null, `Server exited during startup: ${output}`);
        try {
            const response = await fetch(`http://127.0.0.1:${port}/up`, { signal: AbortSignal.timeout(500) });
            return response.ok;
        } catch {
            return false;
        }
    }, () => `Real Orionis ${interfaceName} server failed to become ready: ${output}`, 15000);
    return { url: `ws://127.0.0.1:${port}/realtime`, output: () => output };
}

// Native Node WebSocket omits Origin. Send a browser-style upgrade to verify
// the server's origin policy and observe the HTTP status before the Hub starts.
function upgradeStatus(url, origin) {
    const endpoint = new URL(url);
    endpoint.protocol = "http:";
    return new Promise((resolve, reject) => {
        const req = request(endpoint, {
            agent: false,
            signal: AbortSignal.timeout(3000),
            headers: {
                Connection: "Upgrade",
                Upgrade: "websocket",
                Origin: origin,
                "Sec-WebSocket-Key": randomBytes(16).toString("base64"),
                "Sec-WebSocket-Version": "13",
            },
        });
        req.once("error", reject);
        req.once("response", response => {
            response.resume();
            resolve(response.statusCode);
        });
        req.once("upgrade", (response, socket) => {
            socket.destroy();
            resolve(response.statusCode);
        });
        req.end();
    });
}

function makeClient(context, url, options = {}) {
    const client = new RealtimeClient(url, {
        heartbeatIntervalMs: 0,
        connectTimeoutMs: 2500,
        closeTimeoutMs: 500,
        invocationTimeoutMs: 3000,
        reconnect: { enabled: false },
        ...options,
    });
    context.after(() => client.dispose());
    return client;
}

function remoteCode(code) {
    return error => error instanceof RemoteError && error.code === code;
}

for (const interfaceName of ["asgi", "rsgi"]) {
    test(`real Orionis Framework ${interfaceName.toUpperCase()} integration`, { timeout: 45000 }, async context => {
        const server = await startServer(context, interfaceName);

        await context.test("browser upgrades require a matching or explicitly trusted origin", async () => {
            const sameOrigin = new URL(server.url).origin.replace("ws:", "http:");
            assert.equal(await upgradeStatus(server.url, sameOrigin), 101);
            assert.equal(await upgradeStatus(server.url, pageOrigin), 101);
            assert.equal(await upgradeStatus(server.url, "http://127.0.0.1:5173"), 403);
        });

        await context.test("ready handshake, heartbeat, concurrent RPC, Unicode, kwargs and errors", async t => {
            let pongs = 0;
            const client = makeClient(t, server.url, {
                heartbeatIntervalMs: 25,
                heartbeatTimeoutMs: 1000,
                webSocketFactory(url, protocols) {
                    const socket = new WebSocket(url, protocols);
                    socket.addEventListener("message", ({ data }) => {
                        if (JSON.parse(data).type === "pong") pongs++;
                    });
                    return socket;
                },
            });
            await Promise.all([client.connect(), client.connect()]);
            assert.equal(client.state, "connected");
            assert.match(client.connectionId, /^[A-Za-z0-9_-]+$/);
            const value = JSON.parse('{"__proto__":{"inert":true},"nested":["¡Hola! 😀",null,true,1]}');
            assert.deepEqual(await client.invoke("echo", [value], { kwargs: { label: "real" } }), { value, label: "real" });
            assert.equal(await client.invoke("café", ["Unicode alias"]), "Unicode alias");
            const originalId = client.connectionId;
            for (const malformed of ["\ud800", { key: "\udfff" }, { ["\ud800"]: true }]) {
                await assert.rejects(client.invoke("echo", [malformed]), TypeError);
                assert.throws(() => client.stream("echo", [malformed]), TypeError);
            }
            assert.equal(client.connectionId, originalId, "Invalid local Unicode must never reach msgspec and disconnect the server");
            assert.deepEqual(await Promise.all(Array.from({ length: 8 }, (_, i) => client.invoke("add", [i, 10]))), [10, 11, 12, 13, 14, 15, 16, 17]);
            await assert.rejects(client.invoke("missing"), remoteCode("method_not_found"));
            await assert.rejects(client.invoke("add", ["invalid", 2]), remoteCode("validation_error"));
            await assert.rejects(client.invoke("add", [1, 2], { serverTimeout: 999999 }), remoteCode("invalid_arguments"));
            for (const code of ["unauthorized", "forbidden", "application", "internal"]) {
                await assert.rejects(client.invoke("fail", [code]), error => {
                    assert.ok(error instanceof RemoteError);
                    assert.equal(error.code, { application: "application_error", internal: "internal_error" }[code] ?? code);
                    assert.ok(!error.message.includes("private"));
                    return true;
                });
            }
            assert.equal(await client.invoke("add", [20, 22]), 42);
            await eventually(() => pongs >= 2, "Real Orionis did not answer application heartbeat pings");
            assert.equal(client.state, "connected");
        });

        await context.test("application error codes are preserved and their private messages stay on the server", async t => {
            const client = makeClient(t, server.url);
            await client.connect();
            // The 64-character limit applies to client completions decoded by Orionis.
            await assert.rejects(client.invoke("fail", ["long_code"]), error => {
                assert.ok(error instanceof RemoteError);
                assert.equal(error.code, "x".repeat(65));
                assert.equal(error.message, "Invocation failed");
                return true;
            });
            assert.equal(await client.invoke("add", [20, 22]), 42);
        });

        await context.test("events, unsubscribe, bidirectional calls and sanitized callback errors", async t => {
            const client = makeClient(t, server.url);
            const events = [];
            const remove = client.on("notice", args => { events.push(args); });
            const unhandle = client.handle("answer", async ([value], state) => {
                assert.equal(state.connectionId, client.connectionId);
                // Bidirectional RPC must leave the server reader free for this nested call.
                return { value, answer: await client.invoke("add", [20, 22]) };
            });
            await client.connect();
            assert.deepEqual(await client.invoke("notify", ["first"]), { sent: 1, failed: 0 });
            assert.deepEqual(events, [["first"]]);
            remove();
            await client.invoke("notify", ["removed"]);
            assert.deepEqual(events, [["first"]]);
            assert.deepEqual(await client.invoke("ask", ["answer", "question"]), { value: "question", answer: 42 });
            unhandle();
            const sanitized = { code: "client_error", message: "Client invocation failed" };
            assert.deepEqual(await client.invoke("ask", ["answer", null]), sanitized);
            client.handle("reject", () => { throw new Error("private browser detail"); });
            assert.deepEqual(await client.invoke("ask", ["reject", null]), sanitized);
            client.handle("invalidUnicode", () => "\ud800");
            assert.deepEqual(await client.invoke("ask", ["invalidUnicode", null]), sanitized);
            assert.equal(await client.invoke("add", [20, 22]), 42);
        });

        await context.test("Hub-defined groups join, leave and disconnect cleanup", async t => {
            const first = makeClient(t, server.url);
            const second = makeClient(t, server.url);
            const seen = [[], []];
            first.on("notice", args => { seen[0].push(args); });
            second.on("notice", args => { seen[1].push(args); });
            await Promise.all([first.connect(), second.connect()]);
            await Promise.all([first.invoke("join", ["room"]), second.invoke("join", ["room"])]);
            assert.deepEqual(await first.invoke("publish", ["room", "both"]), { sent: 2, failed: 0 });
            await eventually(() => seen[1].length === 1, "Second group member did not receive the event");
            assert.deepEqual(seen, [[["both"]], [["both"]]]);
            await second.invoke("leave", ["room"]);
            assert.deepEqual(await first.invoke("publish", ["room", "one"]), { sent: 1, failed: 0 });
            assert.deepEqual(seen, [[["both"], ["one"]], [["both"]]]);
            await second.invoke("join", ["room"]);
            const previousId = second.connectionId;
            await second.stop();
            await eventually(async () => (await first.invoke("status")).disconnected.includes(previousId), "Disconnect hook did not run");
            assert.deepEqual(await first.invoke("publish", ["room", "after disconnect"]), { sent: 1, failed: 0 });
            await second.connect();
            assert.notEqual(second.connectionId, previousId);
            assert.deepEqual(await first.invoke("publish", ["room", "no replay"]), { sent: 1, failed: 0 });
        });

        await context.test("typed broadcasts distinguish reconnected recipients and reject forged caller identities", async t => {
            const sender = makeClient(t, server.url);
            const recipient = makeClient(t, server.url);
            const notices = [];
            recipient.on("direct", args => { notices.push(args); });
            await Promise.all([sender.connect(), recipient.connect()]);
            const stale = recipient.connectionId;
            await recipient.stop();
            await eventually(async () => (await sender.invoke("status")).disconnected.includes(stale), "Old recipient remained connected");
            await recipient.connect();
            const current = recipient.connectionId;
            assert.notEqual(current, stale);
            await assert.rejects(sender.invoke("direct", [[current]], { kwargs: { connection: current } }), remoteCode("invalid_arguments"));
            await assert.rejects(sender.invoke("direct", [[current], false]), remoteCode("validation_error"));
            for (const value of [null, 0, "Bogotá"]) {
                assert.deepEqual(await sender.invoke("direct", [[stale, current, current], value]), { sent: 1, failed: 1 });
            }
            // A later RPC on this recipient is a delivery barrier for its earlier events.
            await recipient.invoke("status");
            assert.deepEqual(notices, [null, 0, "Bogotá"].map(value => [sender.connectionId, value]));
        });

        await context.test("slow readers receive buffered items before a stream's terminal error", async t => {
            let ended = false;
            const client = makeClient(t, server.url, {
                webSocketFactory(url, protocols) {
                    const socket = new WebSocket(url, protocols);
                    socket.addEventListener("message", ({ data }) => {
                        if (JSON.parse(data).type === "stream_complete") ended = true;
                    });
                    return socket;
                },
            });
            await client.connect();
            const stream = client.stream("partial");
            await eventually(() => ended, "The failing generator never sent a terminal frame");
            assert.deepEqual(await stream.next(), { value: 0, done: false });
            assert.deepEqual(await stream.next(), { value: 1, done: false });
            await assert.rejects(stream.next(), error => {
                assert.ok(error instanceof RemoteError);
                assert.equal(error.code, "feed_failed");
                assert.equal(error.message, "Invocation failed");
                return true;
            });
            assert.equal(await client.invoke("add", [20, 22]), 42);
        });

        await context.test("a saturated connection rejects new calls and streams without affecting another client", async t => {
            const client = makeClient(t, server.url);
            const observer = makeClient(t, server.url);
            await Promise.all([client.connect(), observer.connect()]);
            const markers = Array.from({ length: serverCapacity }, (_, i) => `busy-${i}`);
            const streams = markers.map(marker => client.stream("watch", [marker], { timeoutMs: 0 }));
            const first = await Promise.all(streams.map(stream => stream.next()));
            assert.deepEqual(first.map(item => item.value), markers);
            await assert.rejects(client.invoke("add", [20, 22]), remoteCode("busy"));
            await assert.rejects(client.stream("updates", [1]).next(), remoteCode("busy"));
            assert.equal(await observer.invoke("add", [20, 22]), 42);
            await Promise.all(streams.map(stream => stream.return()));
            await eventually(async () => {
                const { finished } = await observer.invoke("status");
                return markers.every(marker => finished.includes(marker));
            }, "Cancellation did not release server producers");
            assert.equal(await client.invoke("add", [20, 22]), 42);
        });

        await context.test("streams, admission errors, cancellation and server deadlines", async t => {
            const client = makeClient(t, server.url);
            await client.connect();
            const values = [];
            for await (const value of client.stream("updates", [4])) values.push(value);
            assert.deepEqual(values, [0, 1, 2, 3]);
            await assert.rejects(client.stream("missing").next(), remoteCode("method_not_found"));
            await assert.rejects(client.stream("updates", [1], { serverTimeout: 999999 }).next(), remoteCode("invalid_arguments"));
            const stream = client.stream("watch", ["stream-break"]);
            for await (const value of stream) {
                assert.equal(value, "stream-break");
                break;
            }
            await eventually(async () => (await client.invoke("status")).finished.includes("stream-break"), "Server stream iterator was not closed after cancellation");
            const started = new Promise(resolve => client.on("started", resolve));
            const controller = new AbortController();
            const pending = client.invoke("hold", ["aborted-call"], { signal: controller.signal });
            const rejected = assert.rejects(pending, AbortError);
            assert.deepEqual(await started, ["aborted-call"]);
            controller.abort();
            await rejected;
            await eventually(async () => (await client.invoke("status")).finished.includes("aborted-call"), "Server call was not cancelled");
            await assert.rejects(client.invoke("hold", ["server-deadline"], { serverTimeout: 0.05 }), remoteCode("timeout"));
            const timedStream = client.stream("watch", ["stream-deadline"], { serverTimeout: 0.05 });
            assert.equal((await timedStream.next()).value, "stream-deadline");
            await assert.rejects(timedStream.next(), remoteCode("timeout"));
            assert.deepEqual((await client.invoke("status")).active, []);
        });

        await context.test("an HTTP 403 during the handshake exhausts the configured retries", async t => {
            const attempts = [];
            const denied = makeClient(t, ({ attempt }) => {
                attempts.push(attempt);
                return server.url.replace("/realtime", "/denied");
            }, {
                reconnect: { enabled: true, maxAttempts: 2, initialDelayMs: 0 },
            });
            await assert.rejects(denied.connect(), ConnectionError);
            assert.deepEqual(attempts, [0, 1, 2]);
            assert.equal(denied.state, "idle");
        });

        await context.test("handshake rejection and voluntary shutdown settle pending work", async t => {
            const denied = makeClient(t, server.url.replace("/realtime", "/denied"));
            await assert.rejects(denied.connect(), ConnectionError);
            assert.equal(denied.state, "idle");
            const client = makeClient(t, server.url);
            const observer = makeClient(t, server.url);
            await Promise.all([client.connect(), observer.connect()]);
            const oldId = client.connectionId;
            const stream = client.stream("watch", ["dispose-stream"]);
            await stream.next();
            const next = assert.rejects(stream.next(), ConnectionError);
            await client.dispose();
            await next;
            await eventually(async () => {
                const state = await observer.invoke("status");
                return state.finished.includes("dispose-stream") && state.disconnected.includes(oldId);
            }, "Server retained work or registration after dispose");
            assert.equal(client.state, "disposed");
            assert.equal(client.connectionId, null);
            await assert.rejects(client.connect(), error => error.code === "disposed");
        });

        await context.test("adapter-specific server close and reconnection policy", async t => {
            const client = makeClient(t, server.url, {
                heartbeatIntervalMs: 50,
                heartbeatTimeoutMs: 500,
                reconnect: { enabled: true, maxAttempts: 2, initialDelayMs: 10, maxDelayMs: 20, jitter: 0 },
            });
            const states = [];
            client.onState(({ state }) => { states.push(state); });
            await client.connect();
            const oldId = client.connectionId;
            await assert.rejects(client.invoke("interrupt"), ConnectionError);
            if (interfaceName === "asgi") {
                await eventually(() => client.state === "connected" && client.connectionId !== oldId, "ASGI restart close did not reconnect");
                assert.ok(states.includes("reconnecting"));
            } else {
                // RSGI cannot transmit a restart code. Depending on the transport,
                // native WebSocket observes normal closure or a heartbeat/send failure.
                await eventually(() => client.state === "idle" ||
                    (client.state === "connected" && client.connectionId !== oldId),
                "RSGI interruption did not settle or recover");
                if (client.state === "idle") {
                    assert.ok(!states.includes("reconnecting"));
                    await client.connect();
                } else {
                    assert.ok(states.includes("reconnecting"));
                }
                assert.notEqual(client.connectionId, oldId);
            }
            assert.equal(await client.invoke("add", [20, 22]), 42);
        });
    });
}
