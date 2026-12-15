"""Inkday prototype dev server: static files + live reload over Server-Sent Events.

CSS changes are swapped in place (page state survives); JS/HTML changes reload the page.
data/ is left alone because the app polls it itself.
Usage: python3 dev.py [port]
"""
import http.server, os, pathlib, sys, threading, time

ROOT = pathlib.Path(__file__).parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5193
WATCH = ("*.css", "*.js", "*.html")
clients, lock = [], threading.Lock()

def snapshot():
    return {p: p.stat().st_mtime_ns for pat in WATCH for p in ROOT.glob(pat)}

def watch():
    last = snapshot()
    while True:
        time.sleep(0.25)
        now = snapshot()
        changed = [p for p in now if last.get(p) != now[p]] + [p for p in last if p not in now]
        last = now
        if not changed:
            continue
        kind = "css" if all(p.suffix == ".css" for p in changed) else "reload"
        print(f"[dev] {kind}: {', '.join(p.name for p in changed)}", flush=True)
        with lock:
            for q in list(clients):
                q.append(kind)

class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **k):
        super().__init__(*a, directory=str(ROOT), **k)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass

    def do_GET(self):
        if self.path != "/__events":
            return super().do_GET()
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()
        q = []
        with lock:
            clients.append(q)
        try:
            self.wfile.write(b"event: hello\ndata: 1\n\n"); self.wfile.flush()
            while True:
                time.sleep(0.15)
                while q:
                    self.wfile.write(f"event: {q.pop(0)}\ndata: 1\n\n".encode()); self.wfile.flush()
                self.wfile.write(b": ping\n\n"); self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            with lock:
                clients.remove(q)

threading.Thread(target=watch, daemon=True).start()
http.server.ThreadingHTTPServer.daemon_threads = True
print(f"[dev] http://127.0.0.1:{PORT}", flush=True)
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
