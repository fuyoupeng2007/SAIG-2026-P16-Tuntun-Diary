"""Same-origin P16 demonstration. No desktop files or shared ledger exposed."""
from pathlib import Path
import re,secrets,time
from fastapi.responses import FileResponse,RedirectResponse,JSONResponse
from fastapi.staticfiles import StaticFiles
from backend.main import app
root=Path(__file__).resolve().parent/'frontend/dist'
app.mount('/assets',StaticFiles(directory=root/'assets'))
@app.get('/')
def start():
    return RedirectResponse('/demo/16')
@app.get('/demo/16')
@app.get('/order-16')
@app.get('/agent')
@app.get('/connect')
def ui():
    return FileResponse(root/'index.html')
sessions={}
@app.middleware('http')
async def isolate(request,call_next):
    path=request.url.path
    if path=='/api/v1/practice' and request.method=='POST':
        now=time.monotonic()
        for key in list(sessions):
            if sessions[key]<now: sessions.pop(key,None)
        if len(sessions)>=150:return JSONResponse({'error':'busy'},429)
        request.scope['headers']=[(k,v) for k,v in request.scope['headers'] if k!=b'idempotency-key']+[(b'idempotency-key',secrets.token_hex(16).encode())]
        from starlette.requests import Request
        result=await call_next(Request(request.scope,request.receive))
        if result.status_code!=200:return result
        import json
        obj=json.loads(b''.join([b async for b in result.body_iterator]))
        sessions[obj['space']]=now+7200
        return JSONResponse(obj,headers={'Cache-Control':'no-store'})
    if path in ('/','/demo/16','/order-16','/agent','/connect','/health','/api/health') or path.startswith('/assets/'):
        return await call_next(request)
    token=request.headers.get('x-practice','')
    if sessions.get(token,0)<time.monotonic() or request.headers.get('x-inbox-key') is not None:
        return JSONResponse({'error':'practice required'},403)
    if not (re.fullmatch(r'/(?:agents/S[0-9]{2}/)?(?:a2a|\.well-known/agent-card\.json|rest/.*)',path) or re.fullmatch(r'/api/v1/(?:snapshot|orders|orders/[0-9]+/[a-z_]+|audit/reconciliation|privacy/.*|lab/.*|agent/.*|inbox|tasks|credit|me/limits|profile|offers|ledger|contacts?)',path)):
        return JSONResponse({'error':'outside practice'},403)
    return await call_next(request)
