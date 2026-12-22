#!/usr/bin/env python3
"""Mock OpenAI-compatible chat endpoint used only for browser verification of NOVA AI Studio.

Returns a fixed component payload so the studio's fetch → parse → insert → save
path can be exercised end to end without any external service or real key.
"""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer

REPLY = {
    "choices": [
        {
            "message": {
                "content": json.dumps(
                    {
                        "components": [
                            {
                                "type": "column",
                                "props": {"gap": 10, "background": "#f7f8fc", "padding": 16, "radius": 14},
                                "children": [
                                    {"type": "text", "props": {"text": "Welcome back", "fontSize": 22, "weight": "700"}},
                                    {"type": "input", "props": {"placeholder": "Email address", "inputType": "email"}},
                                    {"type": "button", "props": {"text": "Continue", "background": "#35446d", "color": "#ffffff"}}
                                ]
                            }
                        ]
                    }
                )
            }
        }
    ]
}

CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, authorization, x-api-key, anthropic-version",
}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def _send(self, code, payload):
        body = json.dumps(payload).encode()
        self.send_response(code)
        for key, value in CORS.items():
            self.send_header(key, value)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(204)
        for key, value in CORS.items():
            self.send_header(key, value)
        self.end_headers()

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        self.rfile.read(length)
        if self.path.startswith("/v1/chat/completions"):
            self._send(200, REPLY)
        else:
            self._send(404, {"error": {"message": "unknown path"}})


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 8787), Handler).serve_forever()
