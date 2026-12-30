"""
Lightweight HTTP REST API + Static Server
for Smart Farming Monitoring System.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import threading
import time

from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any


# ==========================================
# 1. CONFIGURATION
# ==========================================

BASE_DIR = Path(__file__).resolve().parent

# ESP32 API Authentication
API_KEY = os.environ.get(
    "SMART_FARM_API_KEY",
    "AgroPulse_ESP32_YourNewSecretKey_2026"
)


# ==========================================
# 2. SMART FARM SYSTEM STATE
# ==========================================

class SmartFarmState:

    def __init__(self) -> None:

        self.lock = threading.RLock()

        # Latest Sensor Data
        self.latest: dict[str, Any] | None = None

        # Sensor History
        self.history: list[dict[str, Any]] = []

        # Water Pump Configuration
        self.pump = {
            "pump_on": False,
            "mode": "auto",
            "soil_threshold": 35,
            "updated_ms": int(time.time() * 1000),
        }


STATE = SmartFarmState()


# ==========================================
# 3. HTTP REQUEST HANDLER
# ==========================================

class SmartFarmHandler(BaseHTTPRequestHandler):

    protocol_version = "HTTP/1.1"

    # Disable default logging
    def log_message(self, format: str, *args: Any) -> None:
        return

    # --------------------------------------
    # CORS CONFIGURATION
    # --------------------------------------

    def _cors(self) -> None:

        self.send_header(
            "Access-Control-Allow-Origin", "*"
        )

        self.send_header(
            "Access-Control-Allow-Methods",
            "GET, POST, OPTIONS"
        )

        self.send_header(
            "Access-Control-Allow-Headers",
            "Content-Type, X-API-Key"
        )

    # --------------------------------------
    # SEND JSON RESPONSE
    # --------------------------------------

    def _send_json(self, code: int, payload: Any) -> None:

        body = json.dumps(payload).encode("utf-8")

        self.send_response(code)

        self._cors()

        self.send_header(
            "Content-Type",
            "application/json; charset=utf-8"
        )

        self.send_header(
            "Cache-Control", "no-store"
        )

        self.send_header(
            "Content-Length", str(len(body))
        )

        self.end_headers()

        self.wfile.write(body)

    # --------------------------------------
    # READ JSON REQUEST
    # --------------------------------------

    def _read_json(self) -> tuple[bool, dict[str, Any]]:

        try:
            length = int(
                self.headers.get("Content-Length", "0")
            )

        except ValueError:
            return False, {}

        # Prevent excessively large requests
        if length < 0 or length > 65536:
            return False, {}

        if length == 0:
            return True, {}

        raw = self.rfile.read(length)

        try:

            parsed = json.loads(
                raw.decode("utf-8")
            )

            if isinstance(parsed, dict):
                return True, parsed

            return False, {}

        except (UnicodeDecodeError, json.JSONDecodeError):
            return False, {}

    # --------------------------------------
    # CHECK API KEY
    # --------------------------------------

    def _check_api_key(self) -> bool:

        received_key = self.headers.get(
            "X-API-Key", ""
        )

        return received_key == API_KEY

    # --------------------------------------
    # SERVE STATIC FILES
    # --------------------------------------

    def _serve_file(self, rel: str) -> None:

        clean = rel.lstrip("/") or "index.html"

        target = (BASE_DIR / clean).resolve()

        try:

            target.relative_to(BASE_DIR)

        except ValueError:

            self._send_json(
                HTTPStatus.NOT_FOUND,
                {"error": "Not found"}
            )

            return

        if not target.is_file():

            self._send_json(
                HTTPStatus.NOT_FOUND,
                {"error": "Not found"}
            )

            return

        mime, _ = mimetypes.guess_type(
            str(target)
        )

        mime = mime or "application/octet-stream"

        if mime.startswith("text/") or mime == "application/javascript":

            mime = f"{mime}; charset=utf-8"

        data = target.read_bytes()

        self.send_response(HTTPStatus.OK)

        self.send_header(
            "Content-Type", mime
        )

        self.send_header(
            "Cache-Control", "no-cache"
        )

        self.send_header(
            "Content-Length", str(len(data))
        )

        self.end_headers()

        self.wfile.write(data)

    # ======================================
    # 4. OPTIONS REQUEST
    # ======================================

    def do_OPTIONS(self) -> None:

        self.send_response(
            HTTPStatus.NO_CONTENT
        )

        self._cors()

        self.send_header(
            "Content-Length", "0"
        )

        self.end_headers()

    # ======================================
    # 5. GET REQUEST
    # ======================================

    def do_GET(self) -> None:

        path = self.path.split("?", 1)[0]

        # HEALTH CHECK
        if path == "/api/health":

            self._send_json(
                200,
                {
                    "ok": True,
                    "service": "Smart Farming Monitoring System"
                }
            )

            return

        # GET SENSOR DATA
        if path == "/api/sensors":

            with STATE.lock:

                self._send_json(
                    200,
                    {
                        "latest": STATE.latest,
                        "history": STATE.history[-100:],
                        "pump": STATE.pump
                    }
                )

            return

        # GET PUMP STATUS
        if path == "/api/pump":

            with STATE.lock:

                self._send_json(
                    200,
                    STATE.pump
                )

            return

        # DASHBOARD HOME PAGE
        if path in ("/", "/index.html"):

            self._serve_file("index.html")

            return

        # OTHER STATIC FILES
        self._serve_file(path)

    # ======================================
    # 6. POST REQUEST
    # ======================================

    def do_POST(self) -> None:

        path = self.path.split("?", 1)[0]

        ok, body = self._read_json()

        # CHECK JSON
        if not ok:

            self._send_json(
                400,
                {
                    "ok": False,
                    "error": "Invalid JSON"
                }
            )

            return

        # ==================================
        # ESP32 SENSOR DATA
        # ==================================

        if path == "/api/sensors":

            # CHECK API KEY
            if not self._check_api_key():

                self._send_json(
                    401,
                    {
                        "ok": False,
                        "error": "Invalid API Key"
                    }
                )

                return

            # REQUIRED SENSOR FIELDS
            required = (
                "temperature",
                "humidity",
                "soil_moisture",
                "light_lux",
                "water_level"
            )

            if not all(k in body for k in required):

                self._send_json(
                    400,
                    {
                        "ok": False,
                        "error": f"Missing required fields: {required}"
                    }
                )

                return

            # CONVERT SENSOR DATA
            try:

                entry = {

                    "device_id": str(
                        body.get(
                            "device_id",
                            "esp32-farm-node-01"
                        )
                    ),

                    "temperature": float(
                        body["temperature"]
                    ),

                    "humidity": float(
                        body["humidity"]
                    ),

                    "soil_moisture": float(
                        body["soil_moisture"]
                    ),

                    "light_lux": int(
                        body["light_lux"]
                    ),

                    "water_level": float(
                        body["water_level"]
                    ),

                    "pump_state": bool(
                        body.get("pump_state", False)
                    ),

                    "rssi": int(
                        body.get("rssi", -58)
                    ),

                    "timestamp": int(
                        time.time() * 1000
                    ),
                }

            except (ValueError, TypeError, OverflowError):

                self._send_json(
                    400,
                    {
                        "ok": False,
                        "error": "Invalid sensor values"
                    }
                )

                return

            # ==================================
            # AUTOMATIC WATER PUMP CONTROL
            # ==================================

            with STATE.lock:

                if STATE.pump["mode"] == "auto":

                    # Water level too low
                    if entry["water_level"] < 15:

                        STATE.pump["pump_on"] = False

                    # Soil is dry
                    elif (
                        entry["soil_moisture"]
                        < STATE.pump["soil_threshold"]
                    ):

                        STATE.pump["pump_on"] = True

                    # Soil is sufficiently wet
                    elif (
                        entry["soil_moisture"]
                        >= STATE.pump["soil_threshold"] + 6
                    ):

                        STATE.pump["pump_on"] = False

                # UPDATE LATEST DATA
                STATE.latest = entry

                # SAVE SENSOR HISTORY
                STATE.history.append(entry)

                # LIMIT HISTORY TO 500 RECORDS
                if len(STATE.history) > 500:

                    STATE.history = STATE.history[-500:]

                pump_snapshot = dict(
                    STATE.pump
                )

            # SEND RESPONSE TO ESP32
            self._send_json(
                200,
                {
                    "ok": True,
                    "pump": pump_snapshot
                }
            )

            return

        # ==================================
        # WATER PUMP CONTROL
        # ==================================

        if path == "/api/pump":

            with STATE.lock:

                # MANUAL PUMP CONTROL
                if "pump_on" in body:

                    if not isinstance(body["pump_on"], bool):

                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": "pump_on must be true or false"
                            }
                        )

                        return

                    STATE.pump["pump_on"] = body["pump_on"]

                # AUTO / MANUAL MODE
                if "mode" in body:

                    if body["mode"] not in ("auto", "manual"):

                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": "Mode must be auto or manual"
                            }
                        )

                        return

                    STATE.pump["mode"] = body["mode"]

                # SOIL MOISTURE THRESHOLD
                if "soil_threshold" in body:

                    try:

                        threshold = int(
                            body["soil_threshold"]
                        )

                    except (ValueError, TypeError):

                        self._send_json(
                            400,
                            {
                                "ok": False,
                                "error": "Invalid soil threshold"
                            }
                        )

                        return

                    STATE.pump["soil_threshold"] = max(
                        15,
                        min(75, threshold)
                    )

                # UPDATE TIME
                STATE.pump["updated_ms"] = int(
                    time.time() * 1000
                )

                pump_snapshot = dict(
                    STATE.pump
                )

            self._send_json(
                200,
                {
                    "ok": True,
                    "pump": pump_snapshot
                }
            )

            return

        # ==================================
        # UNKNOWN ENDPOINT
        # ==================================

        self._send_json(
            404,
            {
                "ok": False,
                "error": "Unknown endpoint"
            }
        )


# ==========================================
# 7. START SERVER
# ==========================================

def main() -> None:

    parser = argparse.ArgumentParser(
        description="Smart Farming Monitoring System Server"
    )

    parser.add_argument(
        "--host",
        default=os.environ.get(
            "HOST", "0.0.0.0"
        )
    )

    parser.add_argument(
        "--port",
        type=int,
        default=int(
            os.environ.get("PORT", "8001")
        )
    )

    args = parser.parse_args()

    server = ThreadingHTTPServer(
        (args.host, args.port),
        SmartFarmHandler
    )

    print("=" * 55)

    print(" SMART FARMING MONITORING SYSTEM")

    print("=" * 55)

    print(
        f"Server running at: http://localhost:{args.port}"
    )

    print(
        f"Dashboard: http://localhost:{args.port}/"
    )

    print(
        f"API Health: http://localhost:{args.port}/api/health"
    )

    print("=" * 55)

    try:

        server.serve_forever()

    except KeyboardInterrupt:

        print("\nServer stopped.")

    finally:

        server.server_close()


# ==========================================
# 8. MAIN PROGRAM
# ==========================================

if __name__ == "__main__":

    main()
