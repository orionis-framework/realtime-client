"""Run real Orionis routes in an isolated Granian server for the JS integration suite.

No protocol envelopes are reproduced here: HubRuntime, HubProtocol, the connection
manager, authentication error mapping and WebSocket adapters come from Orionis.
The parent owns stdin; closing it stops the exact owned server process tree.
"""

import asyncio
import os
import subprocess
import sys
import tempfile
import threading
from collections.abc import AsyncIterator
from contextlib import suppress
from pathlib import Path

import psutil
from orionis.auth.exceptions import AuthenticationException, AuthorizationException
from orionis.foundation.application import Application
from orionis.metadata.framework import VERSION
from orionis.realtime import Hub, remote, runtime
from orionis.realtime.connection import RealtimeConnection
from orionis.realtime.errors import ClientInvocationError, RPCError

ACTIVE: set[str] = set()
FINISHED: set[str] = set()
DISCONNECTED: set[str] = set()


class IntegrationHub(Hub):
    """Application-owned operations exercising the framework's actual contracts."""

    async def onDisconnect(self, code: int, reason: str | None = None) -> None:
        DISCONNECTED.add(self.context.connection_id)

    @remote
    async def echo(self, value: object, *, label: str = "") -> object:
        return {"value": value, "label": label}

    @remote(name="café")
    async def unicode_name(self, value: str) -> str:
        return value

    @remote
    async def add(self, first: int, second: int) -> int:
        return first + second

    @remote
    async def fail(self, kind: str) -> None:
        if kind == "unauthorized":
            raise AuthenticationException("private authentication detail")
        if kind == "forbidden":
            raise AuthorizationException("private authorization detail")
        if kind == "application":
            raise RPCError("application_error", "private application detail")
        if kind == "long_code":
            raise RPCError("x" * 65, "private application detail")
        raise RuntimeError("private internal detail")

    @remote
    async def ask(self, target: str, value: object) -> object:
        try:
            return await self.clients.caller.invoke(target, value, timeout=2)
        except ClientInvocationError as error:
            return {"code": error.code, "message": error.message}

    @remote
    async def notify(self, value: object) -> object:
        result = await self.clients.caller.send("notice", value)
        return {"sent": result.sent, "failed": result.failed}

    @remote
    async def join(self, group: str) -> None:
        await self.groups.join(group)

    @remote
    async def leave(self, group: str) -> None:
        await self.groups.leave(group)

    @remote
    async def publish(self, group: str, value: object) -> object:
        result = await self.clients.group(group).send("notice", value)
        return {"sent": result.sent, "failed": result.failed}

    @remote
    async def direct(
        self,
        recipients: list[str],
        connection: RealtimeConnection | None,
        value: int | str | None = None,
    ) -> object:
        """
        Send typed data to explicit recipients using the injected caller identity.

        Parameters
        ----------
        recipients : list[str]
            Connection identifiers selected by the test.
        connection : RealtimeConnection or None
            Connection resolved by the framework, never supplied by the client.
        value : int or str or None, optional
            Payload for the selected peers.

        Returns
        -------
        dict
            Successful and failed transport writes.
        """
        if connection is None:
            raise RuntimeError("Missing connection dependency")
        result = await self.clients.clients(recipients).send(
            "direct",
            connection.context.connection_id,
            value,
        )
        return {"sent": result.sent, "failed": result.failed}

    @remote
    async def updates(self, count: int) -> AsyncIterator[int]:
        for value in range(count):
            yield value

    @remote
    async def partial(self) -> AsyncIterator[int]:
        """
        Produce two values before reporting an application error.

        Yields
        ------
        int
            Each item successfully produced before the failure.
        """
        yield 0
        yield 1
        raise RPCError("feed_failed", "private producer detail")

    @remote
    async def watch(self, marker: str) -> AsyncIterator[str]:
        ACTIVE.add(marker)
        try:
            yield marker
            await asyncio.Event().wait()
        finally:
            ACTIVE.discard(marker)
            FINISHED.add(marker)

    @remote
    async def hold(self, marker: str) -> None:
        ACTIVE.add(marker)
        try:
            await self.clients.caller.send("started", marker)
            await asyncio.Event().wait()
        finally:
            ACTIVE.discard(marker)
            FINISHED.add(marker)

    @remote
    async def status(self) -> object:
        return {
            "active": sorted(ACTIVE),
            "finished": sorted(FINISHED),
            "disconnected": sorted(DISCONNECTED),
        }

    @remote
    async def interrupt(self, connection: RealtimeConnection) -> None:
        # Exercise the runtime's connection-owner cancellation / restart path.
        # ASGI sends 1001; RSGI normalizes unsupported outgoing codes to 1000.
        connection.owner.cancel()


class DeniedHub(Hub):
    async def onConnect(self) -> None:
        await self.context.socket.reject(403)


def create_application() -> Application:
    """
    Verify the selected Orionis runtime and mount the temporary Hub routes.

    Returns
    -------
    Application
        Isolated application served by the selected Granian adapter.
    """
    expected = (
        Path(os.environ["ORIONIS_FRAMEWORK_PATH"]) / "orionis/realtime/runtime.py"
    )
    if not expected.samefile(runtime.__file__):
        raise RuntimeError(f"Unexpected Orionis runtime: {runtime.__file__}")
    version = os.environ.get("ORIONIS_FRAMEWORK_VERSION")
    if version and VERSION != version:
        raise RuntimeError(f"Expected Orionis {version}, loaded {VERSION}")
    directory = Path.cwd()
    routes = directory / "routes"
    routes.mkdir()
    (routes / "realtime.py").write_text(
        "from orionis.support.facades import Route\n"
        "from framework_server import IntegrationHub, DeniedHub\n"
        'Route.hub("/realtime", IntegrationHub, protocol="json")\n'
        'Route.hub("/denied", DeniedHub, protocol="json")\n',
        encoding="utf-8",
    )
    return (
        Application(base_path=directory)
        .withRouting(web="routes/realtime.py", health="/up")
        .withConfigApp(debug=False)
        .create()
    )


def serve(directory: str, port: str, interface: str) -> None:
    stopped = threading.Event()

    def await_parent() -> None:
        # Raw descriptor access avoids buffered stdin locks during startup failure.
        while os.read(sys.stdin.fileno(), 1):
            pass
        stopped.set()

    threading.Thread(target=await_parent, daemon=True).start()
    process = subprocess.Popen(
        [
            sys.executable,
            "-B",
            "-m",
            "granian",
            "--interface",
            interface,
            "--host",
            "127.0.0.1",
            "--port",
            port,
            "--workers",
            "1",
            "--loop",
            "asyncio",
            "--log-level",
            "warning",
            "--factory",
            "framework_server:create_application",
        ],
        cwd=directory,
        stdin=subprocess.DEVNULL,
        env={
            **os.environ,
            "PYTHONPATH": os.pathsep.join(
                [
                    str(Path(__file__).resolve().parent),
                    os.environ["PYTHONPATH"],
                ]
            ),
        },
        creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
    )
    owned: dict[int, psutil.Process] = {}
    try:
        root = psutil.Process(process.pid)
        owned[root.pid] = root
        while not stopped.wait(0.05):
            if process.poll() is not None:
                raise RuntimeError(f"Granian exited with status {process.returncode}")
            owned.update((child.pid, child) for child in root.children(recursive=True))
    finally:
        # Retain process identities, not just IDs, to avoid acting on reused PIDs.
        if process.poll() is None:
            with suppress(psutil.NoSuchProcess):
                owned.update(
                    (child.pid, child) for child in root.children(recursive=True)
                )
        for child in owned.values():
            with suppress(psutil.NoSuchProcess):
                child.terminate()
        _, alive = psutil.wait_procs(list(owned.values()), timeout=3)
        for child in alive:
            with suppress(psutil.NoSuchProcess):
                child.kill()
        _, alive = psutil.wait_procs(alive, timeout=3)
        process.wait(timeout=3)
        if alive:
            raise RuntimeError("Test server processes did not stop")


if __name__ == "__main__":
    # Avoid loading the framework checkout's .env, routes, caches, or storage.
    with tempfile.TemporaryDirectory(prefix="orionis-realtime-server-") as temporary:
        serve(temporary, sys.argv[1], sys.argv[2])
