"""Приёмник для export.ts: сохраняет присланные файлы в godot/art/. Только 127.0.0.1."""
import http.server, os, sys

OUT = os.path.join(os.path.dirname(__file__), "..", "..", "godot", "art")
ALLOWED = {"field.glb", "clouds.glb", "landscape.glb", "towers.glb", "props.glb", "landscape.json"} | {
    f"fx-{n}.png" for n in ("glow", "puff", "blast", "halo", "tail", "fire", "wind", "mark")
}


class Handler(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        name = self.path.strip("/")
        if name not in ALLOWED:
            self.send_response(400)
            self._cors()
            self.end_headers()
            return
        data = self.rfile.read(int(self.headers["Content-Length"]))
        os.makedirs(OUT, exist_ok=True)
        with open(os.path.join(OUT, name), "wb") as f:
            f.write(data)
        print("сохранено", name, len(data), "байт", flush=True)
        self.send_response(200)
        self._cors()
        self.end_headers()


http.server.HTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8765), Handler).serve_forever()
