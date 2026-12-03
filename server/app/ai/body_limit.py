"""請求本體大小上限（負責人：A）。

純 ASGI 中介層：只對指定路徑生效，邊讀邊累計實際收到的位元組，超過上限立即回 413，
不再繼續讀入、也不呼叫後方路由。因此缺少 Content-Length、分塊傳輸（chunked）
或 Content-Length 不實時，記憶體用量仍被限制在上限以內。

Content-Length 標頭只用來提早拒絕明顯過大的請求，不作為安全邊界。
本體在上限內時原樣交給 FastAPI，欄位驗證（422）行為不變。
"""

from collections.abc import Iterable

from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send


class BodySizeLimitMiddleware:
    def __init__(self, app: ASGIApp, *, max_bytes: int, paths: Iterable[str]) -> None:
        self.app = app
        self.max_bytes = max_bytes
        self.paths = frozenset(paths)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] not in self.paths:
            await self.app(scope, receive, send)
            return

        declared = _declared_length(scope)
        if declared is not None and declared > self.max_bytes:
            await self._reject(scope, receive, send)
            return

        chunks: list[bytes] = []
        total = 0
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return  # 用戶端已離線，不需回應
            body: bytes = message.get("body", b"")
            total += len(body)
            if total > self.max_bytes:
                await self._reject(scope, receive, send)
                return
            chunks.append(body)
            if not message.get("more_body", False):
                break

        replayed = False

        async def replay() -> Message:
            nonlocal replayed
            if not replayed:
                replayed = True
                return {"type": "http.request", "body": b"".join(chunks), "more_body": False}
            return await receive()

        await self.app(scope, replay, send)

    async def _reject(self, scope: Scope, receive: Receive, send: Send) -> None:
        # 與 FastAPI HTTPException 相同格式：{"detail": "..."}。剩餘本體不再讀取，由伺服器關閉連線。
        response = JSONResponse({"detail": f"request body exceeds {self.max_bytes} bytes"}, status_code=413)
        await response(scope, receive, send)


def _declared_length(scope: Scope) -> int | None:
    for name, value in scope["headers"]:
        if name == b"content-length":
            try:
                return int(value)
            except ValueError:
                return None  # 格式錯誤的標頭不採信，改以實際讀入量判斷
    return None
