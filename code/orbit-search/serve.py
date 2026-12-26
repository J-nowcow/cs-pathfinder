"""Serve the static build on loopback for HTTP and browser checks."""
import argparse
from functools import partial
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit


class StaticHandler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.mjs': 'text/javascript'}

    def send_head(self):
        request = urlsplit(self.path)
        if request.path.endswith('/index.html'):
            self.send_response(HTTPStatus.PERMANENT_REDIRECT)
            destination = request.path.removesuffix('index.html')
            self.send_header('Location', urlunsplit(('', '', destination, request.query, '')))
            self.send_header('Content-Length', '0')
            self.end_headers()
            return None
        target = Path(self.translate_path(request.path))
        if target.is_file() or (target.is_dir() and (target / 'index.html').is_file()):
            return super().send_head()
        missing = Path(self.directory) / '404.html'
        self.send_response(HTTPStatus.NOT_FOUND)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Content-Length', str(missing.stat().st_size))
        self.send_header('X-Robots-Tag', 'noindex, nofollow')
        self.end_headers()
        return missing.open('rb')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('--port', type=int, default=41742)
    args = parser.parse_args()
    handler = partial(StaticHandler, directory=args.directory)
    with ThreadingHTTPServer(('127.0.0.1', args.port), handler) as server:
        print(f'http://127.0.0.1:{server.server_port}', flush=True)
        server.serve_forever()
