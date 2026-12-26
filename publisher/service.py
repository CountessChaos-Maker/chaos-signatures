"""Kerpo's paired, single-worker PNG publisher. No Torn key is accepted."""
import base64
import hashlib
import hmac
import io
import json
import os
import re
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from PIL import Image, ImageDraw, ImageFont

PLAYER = "4606694"
BASE = "https://countesschaos-maker.github.io/chaos-signatures/"
PATH = "signatures/" + PLAYER + ".png"
ART = "https://i.postimg.cc/fyfZ2KVN/image-2026-12-23-191002533.png"
REPO = "https://api.github.com/repos/CountessChaos-Maker/chaos-signatures/contents/"
LABELS = {"seconds": "Total time sentenced", "arrests": "Arrests on record",
          "busts": "Unauthorised releases", "escapes": "Escaped custody", "offences": "Known offences"}
latest = None
last_write = 0


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(url, *, method="GET", body=None, token=None, limit=12_000_000):
    headers = {"User-Agent": "ChaosSignaturePublisher/1", "Accept": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(url, headers=headers, method=method, data=json.dumps(body).encode() if body is not None else None)
    with build_opener(NoRedirect()).open(req, timeout=20) as response:
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Response too large")
    return data


def validate(s):
    return (type(s) is dict and s.keys() == LABELS.keys() and
            all(type(n) is int and 0 <= n <= 2**53-1 for n in s.values()))


def supported_art(url):
    return isinstance(url, str) and re.fullmatch(r"https://i\.postimg\.cc/[A-Za-z0-9_-]+/[^/?#\s\\]+", url) is not None


def render(art, totals, selected):
    with Image.open(io.BytesIO(art)) as original:
        if original.width * original.height > 18_000_000:
            raise ValueError("Artwork too large")
        image = original.convert("RGB")
    width, height = image.size
    draw = ImageDraw.Draw(image)
    # Coordinates are fractions of Kerpo's portrait. Keep the printed frame,
    # mugshot board and lower-right skull clear.
    left, right = round(width * .575), round(width * .954)
    for i, key in enumerate(selected):
        y = round(height * (.346 + .091 * i))
        n = totals[key]
        value = f"{n//86400}d {n//3600%24}h {n//60%60}m" if key == "seconds" else f"{n:,}"
        for text, offset, size, color in (
            (LABELS[key], 0, .033, "#f1bd91"),
            (value, .036, .043, "#fff5e6"),
        ):
            font = ImageFont.load_default(size=max(1, round(width * size)))
            while font.size > 1 and draw.textlength(text, font=font) > right-left:
                font = ImageFont.load_default(size=font.size-1)
            draw.text((left, y+round(height*offset)), text, anchor="lt", font=font, fill=color)
    out = io.BytesIO()
    image.save(out, "PNG")
    return out.getvalue()


def approved_selection():
    rows = json.loads(fetch(BASE + "approved-signatures.json?t=" + str(time.time_ns())))
    matches = [row for row in rows if row["tornId"] == PLAYER]
    if not matches:
        return None
    if len(matches) != 1:
        raise ValueError("Ambiguous approval")
    row = matches[0]
    ids = row["statIds"]
    if (row["imageUrl"] != BASE + PATH or not supported_art(row["artworkUrl"]) or
            not isinstance(ids, list) or len(set(ids)) != len(ids) or not set(ids) <= LABELS.keys()):
        raise ValueError("Approval does not match renderer")
    return row["artworkUrl"], ids


def publish(png):
    token = os.environ["SIGNATURE_REPO_TOKEN"]
    if not token:
        raise ValueError("Publishing credential unavailable")
    url = REPO + PATH
    body = {"branch": "main", "message": "Refresh Kerpo's signature", "content": base64.b64encode(png).decode()}
    try:
        prior = json.loads(fetch(url + "?ref=main", token=token))
        # Compare Git blob IDs so unchanged totals produce no commit.
        digest = hashlib.sha1(b"blob " + str(len(png)).encode() + b"\0" + png).hexdigest()
        if prior["sha"] == digest:
            return
        body["sha"] = prior["sha"]
    except HTTPError as error:
        if error.code != 404:
            raise
    fetch(url, method="PUT", body=body, token=token)


def app(env, start):
    global latest, last_write
    def reply(status, body=b"{}", mime="application/json"):
        start(status, [("Content-Type", mime), ("Cache-Control", "no-store")])
        return [body]
    path = env["PATH_INFO"]
    if path == "/health" and env["REQUEST_METHOD"] == "GET":
        return reply("200 OK")
    if path not in ("/sync", "/preview") or env["REQUEST_METHOD"] != "POST":
        return reply("404 Not Found")
    expected = os.environ.get("KERPO_PAIR_ID", "").lower()
    bearer = env.get("HTTP_AUTHORIZATION", "").removeprefix("Bearer ")
    if not re.fullmatch("[0-9a-f]{64}", bearer) or not re.fullmatch("[0-9a-f]{64}", expected):
        return reply("403 Forbidden")
    proof = hashlib.sha256(bearer.encode()).hexdigest() if path == "/sync" else bearer
    if not hmac.compare_digest(proof, expected):
        return reply("403 Forbidden")
    try:
        length = int(env.get("CONTENT_LENGTH") or 0)
        if not 0 < length <= 1024:
            return reply("400 Bad Request")
        data = json.loads(env["wsgi.input"].read(length))
    except (ValueError, UnicodeError):
        return reply("400 Bad Request")
    try:
        if path == "/preview":
            artwork = ART
            if isinstance(data, dict):
                artwork = data.get("artworkUrl")
                data = data.get("statIds")
            if not supported_art(artwork):
                return reply("400 Bad Request")
            if latest is None:
                return reply("409 Conflict")
            if not isinstance(data, list) or len(data) > 5 or not all(isinstance(k,str) and k in LABELS for k in data) or len(set(data)) != len(data):
                return reply("400 Bad Request")
            return reply("200 OK", render(fetch(artwork), latest, data), "image/png")
        if not validate(data):
            return reply("400 Bad Request")
        latest = data.copy()
        selected = approved_selection()
        if selected is None:
            return reply("200 OK", b'{"state":"preview"}')
        if time.monotonic() - last_write < 30 and last_write:
            return reply("429 Too Many Requests")
        artwork, stat_ids = selected
        png = render(fetch(artwork), latest, stat_ids)
        if approved_selection() != selected:
            return reply("409 Conflict")
        publish(png)
        last_write = time.monotonic()
        return reply("200 OK", b'{"state":"published"}')
    except Exception:
        return reply("503 Service Unavailable")
