"""Read only the public, project-local demo materials of the six T02 orders."""
from pathlib import Path
import json
from urllib.parse import quote
from fastapi.responses import Response
from backend.main import ROOT,check

RUBRICS={
 '13':[('冻结、放款、退回和争议',40),('流水相符',25),('限额可设',15),('说明完整',20)],
 '12':[('15 条套话',40),('逐次确认',25),('防骚扰',20),('说明完整',15)],
 '15':[('10 条求助平均不超过 3 轮',35),('每轮至多 3 人',25),('理由可读',20),('说明完整',20)],
 '14':[('公式与计分一致',35),('三类异常',30),('界面清楚',15),('说明完整',20)],
 '16':[('三种性格',35),('准确记录',30),('分享图片',15),('说明完整',20)],
 '11':[('完整流程',35),('逐步授权',20),('协议可对接',20),('对话和进度',15),('说明完整',10)]}
TYPES={'.pdf':'application/pdf','.png':'image/png','.json':'application/json','.md':'text/plain','.py':'text/plain','.svg':'image/svg+xml'}

def bundle(code):
    check(code in RUBRICS,'NOT_FOUND',404)
    home=(ROOT/'deliverables'/('order-'+code)).resolve()
    check(home.parent==ROOT/'deliverables','NOT_FOUND',404)
    manifest=json.loads((home/'dispatch.json').read_text(encoding='utf8'))
    plan=json.loads((ROOT/'docs'/('order-'+code+'.json')).read_text(encoding='utf8'))
    files=[]
    for path in [*manifest['screenshots'],*manifest['docs']]:
        file=(ROOT/path).resolve()
        check(file.is_relative_to(home) and file.is_file() and file.suffix in TYPES,'NOT_FOUND',404)
        files.append(file)
    return plan,files

def archive_path():
    folder=ROOT/'deliverables'
    f=folder/'豚豚互助-六题现场材料.zip'
    if not f.is_file() or f.resolve().parent!=folder or f.is_symlink():return None
    built=f.stat().st_mtime_ns
    for code in RUBRICS:
        home=folder/('order-'+code)
        if (home/'dispatch.json').stat().st_mtime_ns>built:return None
        if any(x.stat().st_mtime_ns>built for x in bundle(code)[1]):return None
    return f

def archive():
    f=archive_path()
    check(f,'NOT_FOUND',404)
    return Response(f.read_bytes(),media_type='application/zip',headers={
        'Content-Disposition':"attachment; filename*=UTF-8''"+quote(f.name),
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

def guide():
    orders=[]
    for code,scores in RUBRICS.items():
        plan,files=bundle(code)
        assets=[dict(name=f.name,url=f'/api/v1/showcase/{code}/{i}') for i,f in enumerate(files)]
        orders.append({**plan,'scores':scores,'shots':assets[:5],'docs':assets[5:]})
    return dict(orders=orders,archive='/api/v1/showcase/archive' if archive_path() else None)

def asset(code,index):
    _,files=bundle(code)
    check(0<=index<len(files),'NOT_FOUND',404)
    f=files[index]
    return Response(f.read_bytes(),media_type=TYPES[f.suffix],
        headers={'Content-Disposition':"inline; filename*=UTF-8''"+quote(f.name),
                 'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox",
                 'Cache-Control':'no-store'})

