from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler, BaseHTTPRequestHandler
from threading import Thread
from functools import partial
import os

class Origin(ThreadingHTTPServer):
    allow_reuse_address = True

class Static(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

origin = None

def online():
    global origin
    if origin is None:
        origin = Origin(("127.0.0.1", 8765), partial(Static, directory=os.getcwd()))
        Thread(target=origin.serve_forever, daemon=True).start()

def offline():
    global origin
    if origin is not None:
        origin.shutdown()
        origin.server_close()
        origin = None

class Control(BaseHTTPRequestHandler):
    def do_POST(self):
        if self.path == "/offline":
            offline()
        elif self.path == "/online":
            online()
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.end_headers()
        self.wfile.write(b"OK")

online()
ThreadingHTTPServer(("127.0.0.1", 8766), Control).serve_forever()
