from slowapi.errors import RateLimitExceeded
from fastapi.responses import JSONResponse
"""
VSW Restaurant OS — FastAPI Application Entrypoint
Provides enterprise REST API routing, CORS handling, unified exception formatting,
and zero-dependency standalone execution fallback.
"""

import sys
import os
import json
import time
from typing import Any, Dict
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs

# Ensure root paths resolve cleanly
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "../..")))

from app.core.config import settings
from app.core.exceptions import VSWBaseException
from app.api.v1.endpoints.health import get_health_status
from app.api.v1.router import dispatch_v1_route

# ==============================================================================
# 1. FastAPI Application Definition (Production Mode)
# ==============================================================================
try:
    from fastapi import FastAPI, Request, status
    from fastapi.middleware.cors import CORSMiddleware
    from fastapi.responses import JSONResponse
    from app.api.v1.router import api_v1_router

    app = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        description="Multi-tenant restaurant management SaaS with integer paise arithmetic and PhonePe UPI integration.",
        docs_url="/docs",
        redoc_url="/redoc",
    )


    # Configure CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.ALLOWED_ORIGINS or ["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Exception Handlers
    @app.exception_handler(VSWBaseException)
    async def vsw_exception_handler(request: Request, exc: VSWBaseException):
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "success": False,
                "error": exc.to_dict(),
            },
        )

    # Mount API v1 router
    app.include_router(api_v1_router)
    from app.api.v1.endpoints.admin import router as admin_router
    app.include_router(admin_router, prefix="/api/v1")

    import uuid as _uuid

    @app.middleware("http")
    async def add_request_id(request: Request, call_next):
        req_id = request.headers.get("X-Request-Id", str(_uuid.uuid4()))
        response = await call_next(request)
        response.headers["X-Request-Id"] = req_id
        return response

    from slowapi.errors import RateLimitExceeded
    from app.core.security import limiter

    app.state.limiter = limiter

    async def custom_rate_limit_handler(request: Request, exc):
        return JSONResponse(
            status_code=429,
            content={"success": False, "error": {"code": "RATE_LIMIT_EXCEEDED", "message": "Too many requests."}}
        )

    app.add_exception_handler(RateLimitExceeded, custom_rate_limit_handler)

    # Global /health route alias
    @app.get("/health", tags=["Health & Diagnostics"])
    async def global_health():
        return get_health_status()

except ImportError:
    app = None  # type: ignore


# ==============================================================================
# 2. Standalone Zero-Dependency Runner (Local / Development Fallback)
# ==============================================================================
class StandaloneHTTPHandler(BaseHTTPRequestHandler):
    """
    Standard library HTTP handler implementing API v1 routing,
    CORS preflight, and backward compatibility.
    """

    def _set_cors_headers(self, status_code: int = 200, content_type: str = "application/json"):
        self.send_response(status_code)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, PATCH")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With, X-Tenant-Id")
        self.send_header("Content-Type", content_type)
        self.end_headers()

    def _extract_headers(self) -> Dict[str, str]:
        return {k: v for k, v in self.headers.items()}

    def _extract_query_params(self, parsed_url) -> Dict[str, str]:
        raw_params = parse_qs(parsed_url.query)
        return {k: v[0] for k, v in raw_params.items()}

    def _read_json_body(self) -> Dict[str, Any]:
        content_length = int(self.headers.get("Content-Length", 0))
        if content_length > 0:
            try:
                return json.loads(self.rfile.read(content_length).decode("utf-8"))
            except Exception:
                return {}
        return {}

    def do_OPTIONS(self):
        self._set_cors_headers(204)

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query_params = self._extract_query_params(parsed)
        headers = self._extract_headers()

        # Health endpoint
        if path in ("/health", "/api/v1/health", ""):
            payload = get_health_status()
            self._set_cors_headers(200)
            self.wfile.write(json.dumps(payload, indent=2).encode("utf-8"))
            return

        # Delegate to API v1 dispatcher
        status_code, response_data = dispatch_v1_route("GET", path, {}, headers, query_params)
        self._set_cors_headers(status_code)
        self.wfile.write(json.dumps(response_data, indent=2).encode("utf-8"))

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query_params = self._extract_query_params(parsed)
        headers = self._extract_headers()
        body = self._read_json_body()

        status_code, response_data = dispatch_v1_route("POST", path, body, headers, query_params)
        self._set_cors_headers(status_code)
        self.wfile.write(json.dumps(response_data, indent=2).encode("utf-8"))

    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query_params = self._extract_query_params(parsed)
        headers = self._extract_headers()
        body = self._read_json_body()

        status_code, response_data = dispatch_v1_route("PUT", path, body, headers, query_params)
        self._set_cors_headers(status_code)
        self.wfile.write(json.dumps(response_data, indent=2).encode("utf-8"))

    def do_PATCH(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query_params = self._extract_query_params(parsed)
        headers = self._extract_headers()
        body = self._read_json_body()

        status_code, response_data = dispatch_v1_route("PATCH", path, body, headers, query_params)
        self._set_cors_headers(status_code)
        self.wfile.write(json.dumps(response_data, indent=2).encode("utf-8"))

    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        query_params = self._extract_query_params(parsed)
        headers = self._extract_headers()

        status_code, response_data = dispatch_v1_route("DELETE", path, {}, headers, query_params)
        self._set_cors_headers(status_code)
        self.wfile.write(json.dumps(response_data, indent=2).encode("utf-8"))

    def log_message(self, format: str, *args: Any):
        # Concise logging output
        sys.stdout.write(f"[{time.strftime('%Y-%m-%d %H:%M:%S')}] {args[0]} {args[1]} {args[2]}\n")
        sys.stdout.flush()


def run_standalone_server(port: int = 8080):
    """Starts the HTTP server with port-rebinding resilience."""
    HTTPServer.allow_reuse_address = True
    server = None
    target_port = port

    for p in [target_port, 8081, 8082, 8888, 8889, 0]:
        try:
            server = HTTPServer(("0.0.0.0", p), StandaloneHTTPHandler)
            actual_port = server.server_port
            break
        except OSError:
            continue

    if not server:
        raise RuntimeError("Failed to bind HTTP server to any available port.")

    port_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../backend/.port"))
    try:
        os.makedirs(os.path.dirname(port_file), exist_ok=True)
        with open(port_file, "w") as f:
            f.write(str(actual_port))
    except Exception as e:
        print(f"Could not write port file: {e}")

    print(f"============================================================")
    print(f"🚀 VSW Restaurant OS Backend running on http://0.0.0.0:{actual_port}")
    print(f"   API v1 Base:   http://0.0.0.0:{actual_port}/api/v1")
    print(f"   Health Check:  http://0.0.0.0:{actual_port}/api/v1/health")
    print(f"============================================================")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.server_close()


if __name__ == "__main__":
    port_to_use = int(os.environ.get("PORT", settings.PORT))
    run_standalone_server(port_to_use)

