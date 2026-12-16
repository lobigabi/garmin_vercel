import os, hmac, time, json, xml.etree.ElementTree as ET
from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired
from vercel import blob

app = FastAPI()
COOKIE_NAME = "garmin_session"
COOKIE_TTL = 60 * 60 * 24 * 7
XML_PATH = "garmin_data.xml"


def serializer():
    secret = os.environ.get("AUTH_SECRET", "")
    if len(secret) < 32:
        raise RuntimeError("AUTH_SECRET must be set to a random value of at least 32 characters")
    return URLSafeTimedSerializer(secret, salt="garmin-dashboard-session")


def is_logged_in(request: Request) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    try:
        serializer().loads(token, max_age=COOKIE_TTL)
        return True
    except (BadSignature, SignatureExpired, RuntimeError):
        return False


def require_login(request: Request):
    if not is_logged_in(request):
        raise HTTPException(status_code=401, detail="Bejelentkezés szükséges")


class LoginBody(BaseModel):
    password: str


@app.get("/api/status")
async def status(request: Request):
    return {"authenticated": is_logged_in(request)}


@app.post("/api/login")
async def login(body: LoginBody, response: Response):
    expected = os.environ.get("DASHBOARD_PASSWORD", "")
    if not expected:
        raise HTTPException(status_code=500, detail="A DASHBOARD_PASSWORD nincs beállítva a Vercelben")
    if not hmac.compare_digest(body.password, expected):
        raise HTTPException(status_code=401, detail="Hibás jelszó")
    token = serializer().dumps({"ok": True, "issued": int(time.time())})
    response.set_cookie(COOKIE_NAME, token, max_age=COOKIE_TTL, httponly=True,
                        secure=True, samesite="lax", path="/")
    return {"ok": True}


@app.post("/api/logout")
async def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/")
    return {"ok": True}


@app.get("/api/data")
async def get_data(request: Request):
    require_login(request)
    try:
        result = await blob.get_blob(XML_PATH, access="private")
        raw = result.body
    except Exception as exc:
        if "not found" in str(exc).lower() or "404" in str(exc):
            return JSONResponse({"available": False, "message": "Még nincs feltöltött Garmin-adat. Futtasd a sync_windows.bat fájlt a Windows gépeden."})
        raise HTTPException(status_code=503, detail=f"A privát XML nem olvasható: {exc}")
    try:
        root = ET.fromstring(raw)
        datasets = {}
        for section in root.findall("dataset"):
            name = section.attrib.get("name", "unknown")
            node = section.find("json")
            datasets[name] = json.loads(node.text or "null") if node is not None else None
        return {"available": True, "generatedAt": root.attrib.get("generatedAt"), "datasets": datasets}
    except Exception:
        raise HTTPException(status_code=500, detail="A tárolt XML sérült vagy nem támogatott formátumú")


@app.post("/api/sync")
async def manual_sync(request: Request):
    require_login(request)
    raise HTTPException(status_code=409, detail="A Garmin-lekérdezés biztonsági okból a Windows gépeden fut. Indítsd el a sync_windows.bat fájlt.")
