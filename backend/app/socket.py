from __future__ import annotations

import asyncio
from typing import Any

import socketio


class SocketServer:
    def __init__(self) -> None:
        self.sio = socketio.AsyncServer(async_mode="asgi", cors_allowed_origins="*")
        self.app = socketio.ASGIApp(self.sio)
        self._ready = asyncio.Event()

        @self.sio.event
        async def connect(sid, environ, auth):  # noqa: ANN001
            await self.sio.emit("server:hello", {"ok": True}, to=sid)

        @self.sio.event
        async def join_workflow(sid, data):  # noqa: ANN001
            workflow_id = (data or {}).get("workflow_id")
            if workflow_id:
                await self.sio.enter_room(sid, room=f"wf:{workflow_id}")
                await self.sio.emit("server:joined", {"workflow_id": workflow_id}, to=sid)

        @self.sio.event
        async def leave_workflow(sid, data):  # noqa: ANN001
            workflow_id = (data or {}).get("workflow_id")
            if workflow_id:
                await self.sio.leave_room(sid, room=f"wf:{workflow_id}")

    async def emit_workflow(self, workflow_id: str, event: str, payload: dict[str, Any]) -> None:
        await self.sio.emit(event, payload, room=f"wf:{workflow_id}")


socket_server = SocketServer()

