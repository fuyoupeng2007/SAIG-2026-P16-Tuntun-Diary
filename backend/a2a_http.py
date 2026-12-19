"""A2A v1.0 server. Visitors cannot address the regular ledger or invoke owner commands."""
import asyncio
import json
from fastapi import Request, HTTPException
from fastapi.responses import JSONResponse
from backend.a2a_objects import VERSION,card,Fault,require
from backend.practice import selected

HEADERS={'Cache-Control':'no-store','A2A-Version':VERSION}
def answer(obj,status=200):
    return JSONResponse(obj,status_code=status,headers=HEADERS)

def version(req):
    v=req.headers.get('A2A-Version',req.query_params.get('A2A-Version','0.3'))
    require(v==VERSION,'Supported protocol version is 1.0. Send A2A-Version: 1.0',-32009)

async def data(req):
    raw=bytearray()
    async for chunk in req.stream():
        raw.extend(chunk)
        require(len(raw)<=65536,'Request too large',-32600)
    try:
        obj=json.loads(raw or b'{}',parse_constant=lambda _: (_ for _ in ()).throw(ValueError()))
        json.dumps(obj,ensure_ascii=False,allow_nan=False).encode('utf8')
        return obj
    except (ValueError,UnicodeError,RecursionError):raise Fault(-32700,'Parse error')

def rest_error(exc):
    code,reason={-32001:(404,'NOT_FOUND'),-32002:(409,'FAILED_PRECONDITION'),
        -32003:(400,'INVALID_ARGUMENT'),-32004:(400,'INVALID_ARGUMENT'),
        -32005:(415,'INVALID_ARGUMENT'),-32007:(404,'NOT_FOUND'),
        -32601:(404,'NOT_FOUND')}.get(exc.code,(400,'INVALID_ARGUMENT'))
    return answer({'code':code,'message':exc.detail,'status':reason},code)

def mount(app,db,spaces):
    from backend.main import IDS
    def guest():
        return spaces.start('public-tuntun-a2a-studio-v1')
    @app.get('/api/v1/a2a/guest')
    def guest_space():
        return answer(dict(space=guest()))
    @app.get('/.well-known/agent-card.json')
    async def discovery():
        return answer(card('S01',root=True))
    @app.get('/agents/{peer}/.well-known/agent-card.json')
    async def peer_card(peer:str):
        if peer not in IDS:raise HTTPException(404,'No such agent')
        return answer(card(peer))

    def execute(sender,peer,method,params):
        from backend.a2a_tasks import apply
        target=selected.get() or spaces.locate(guest())
        try:
            with db.session(True,target) as (c,now):
                return apply(c,now,sender,peer,method,params)
        except HTTPException as e:raise Fault(-32602,str(e.detail))

    async def call(req,peer,method,p):
        version(req)
        require(peer in IDS,'Unknown agent',-32601)
        require(isinstance(p,dict))
        if req.headers.get('X-Tuntun-Ticket'):
            from backend.a2a_peers import mesh
            return await mesh.receive(req.headers['X-Tuntun-Ticket'],peer,method,p)
        sender='S03' if peer=='S02' else 'S02'
        if selected.get():sender=req.headers.get('X-Demo-Actor',sender)
        require(sender in IDS and sender!=peer,'请使用另一位虚拟来访者')
        result=await asyncio.to_thread(execute,sender,peer,method,p)
        # A2A 1.0 waits by default, releasing the DB transaction between observations.
        if method=='SendMessage' and not p.get('configuration',{}).get('returnImmediately',False):
            while result.get('task',{}).get('status',{}).get('state')=='TASK_STATE_WORKING':
                if await req.is_disconnected():break
                await asyncio.sleep(.4)
                params={'id':result['task']['id'],'historyLength':p.get('configuration',{}).get('historyLength')}
                result={'task':await asyncio.to_thread(execute,sender,peer,'GetTask',params)}
        return result

    async def rpc(req,peer):
        rid=None
        try:
            b=await data(req)
            require(isinstance(b,dict) and b.get('jsonrpc')=='2.0' and isinstance(b.get('method'),str)
                and 'id' in b and type(b['id']) in (str,int,type(None)),'Invalid Request',-32600)
            rid=b['id']
            value=await call(req,peer,b['method'],b.get('params',{}))
            return answer(dict(jsonrpc='2.0',id=rid,result=value))
        except Fault as e:
            return answer(dict(jsonrpc='2.0',id=rid,error=dict(code=e.code,message=e.detail)))

    @app.post('/a2a')
    async def root_rpc(request:Request):
        return await rpc(request,'S01')
    @app.post('/agents/{peer}/a2a')
    async def agent_rpc(request:Request,peer:str):
        return await rpc(request,peer)

    async def rest(req,peer,path):
        try:
            if req.method=='POST':
                p=await data(req)
                require(isinstance(p,dict))
                if path=='message:send':method='SendMessage'
                elif path.startswith('tasks/') and path.endswith(':cancel'):
                    method='CancelTask'
                    tid=path[6:-7]
                    require('id' not in p or p['id']==tid,'Task id mismatch')
                    p['id']=tid
                elif path=='message:stream' or path.endswith(':subscribe'):raise Fault(-32004,'Streaming is not supported')
                else:raise Fault(-32601,'Method not found')
            else:
                p=dict(req.query_params)
                if path=='tasks':method='ListTasks'
                elif path.startswith('tasks/'):
                    method='GetTask'
                    p['id']=path[6:]
                else:raise Fault(-32601,'Method not found')
                for k in ('pageSize','historyLength'):
                    if k in p:
                        require(p[k].isascii() and p[k].isdigit() and len(p[k])<=9)
                        p[k]=int(p[k])
                if 'includeArtifacts' in p:
                    require(p['includeArtifacts'].lower() in ('true','false'))
                    p['includeArtifacts']=p['includeArtifacts'].lower()=='true'
            return answer(await call(req,peer,method,p))
        except Fault as e:return rest_error(e)

    @app.api_route('/rest/{path:path}',methods=['GET','POST'])
    async def root_rest(request:Request,path:str):
        return await rest(request,'S01',path)
    @app.api_route('/agents/{peer}/rest/{path:path}',methods=['GET','POST'])
    async def agent_rest(request:Request,peer:str,path:str):
        return await rest(request,peer,path)

