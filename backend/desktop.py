"""Run the local web UI in the default browser after the server has bound."""
import os
import webbrowser

import uvicorn

from backend.server_standalone import app


class DesktopServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets=sockets)
        if self.started and os.getenv("GST_NO_BROWSER") != "1":
            webbrowser.open("http://127.0.0.1:8001/")


if __name__ == "__main__":
    DesktopServer(uvicorn.Config(app, host="127.0.0.1", port=8001)).run()
