"""Wire transport between local actors. Only approved, exact messages have single-use tickets.
No nested connection touches SQLite. The outer transaction alone persists the whole exchange.
"""
import asyncio
from concurrent.futures import Future,ThreadPoolExecutor
import json
import secrets
import threading
import time
from urllib.request import build_opener,ProxyHandler,Request as HTTPRequest,HTTPRedirectHandler
from backend.actors import campus,Request,Receipt
from backend.a2a_objects import BASE,VERSION,uid,require,Fault,message
from backend.main import IDS,check

def binding_of(event):
    mode=event.get('binding','JSONRPC')
    check(mode in ('JSONRPC','HTTP+JSON'),'不支持的 A2A 协议模式')
    return mode

def result_of(trace):
    res=trace['response']
    return res['result'] if trace['binding']=='JSONRPC' else res

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args):return None

class Mesh:
    def __init__(self):
        self.network=False
        self.tickets={}
        self.lock=threading.Lock()

    def deliver(self,key,peer,method,params):
        with self.lock:entry=self.tickets.pop(key,None)
        require(entry is not None,'无效的本机调用凭据')
        bound,expected,job,barrier=entry
        require(peer==bound and method=='SendMessage' and params==expected,'请求和主人授权的内容不一致')
        future=Future()
        campus.peers[peer].inbox.put((job,barrier,future))
        return future

    def reply(self,peer,params,res):
        m=params['message']
        label={'ASK_OWNER':'已交给主人决定，尚未接单。','BUSY':'该时段不可用。','DECLINE':'本轮婉拒。'}.get(res.get('screen'),'豚豚已收到这条更新。')
        what=m['parts'][1]['data'].get('kind')
        visible={k:v for k,v in res.items() if k!='accept'}
        if what=='MATCH':
            visible.update(accept=res['accept'],simulation=True)
            label='虚拟匹配预筛已完成，不创建约定。'
        return {'message':message(label,context=m['contextId'],data=visible)}

    async def receive(self,key,peer,method,params):
        result=await asyncio.wait_for(asyncio.wrap_future(self.deliver(key,peer,method,params)),7)
        return self.reply(peer,params,result)

    def send_one(self,recipient,event,job,barrier):
        assert recipient in IDS and event['sender'] in IDS
        base=BASE+'/agents/'+recipient
        discovery=base+'/.well-known/agent-card.json'
        binding=binding_of(event)
        rpc=binding=='JSONRPC'
        interface=base+('/a2a' if rpc else '/rest')
        url=interface if rpc else interface+'/message:send'
        payload=dict(skill='tuntun.cooperate',kind=event['kind'],sender=event['sender'],**event['payload'])
        m=message(event['text'],role='ROLE_USER',mid=uid(),context=event['task'],data=payload)
        params={'message':m}
        req=dict(jsonrpc='2.0',id=uid(),method='SendMessage',params=params) if rpc else params
        key=secrets.token_urlsafe(32)
        if isinstance(job,Receipt):job=Receipt(m['messageId'],event['kind'])
        with self.lock:self.tickets[key]=(recipient,params,job,barrier)
        begin=time.time_ns()//1000000
        try:
            if self.network:
                http=build_opener(ProxyHandler({}),NoRedirect())
                headers={'A2A-Version':VERSION,'Content-Type':'application/json'}
                with http.open(HTTPRequest(discovery,headers=headers),timeout=4) as r:
                    card=json.load(r)
                assert any(x['url']==interface and x['protocolVersion']==VERSION and x['protocolBinding']==binding for x in card['supportedInterfaces'])
                body=json.dumps(req,ensure_ascii=False).encode()
                with http.open(HTTPRequest(url,body,{**headers,'X-Tuntun-Ticket':key}),timeout=9) as r:
                    res=json.load(r)
            else:
                # In-process transport is only used by unit tests. There is no fallback on a wire failure.
                f=self.deliver(key,recipient,'SendMessage',params)
                reply=self.reply(recipient,params,f.result(timeout=7))
                res=dict(jsonrpc='2.0',id=req['id'],result=reply) if rpc else reply
            if rpc:assert res['id']==req['id'] and res['jsonrpc']=='2.0'
            response=(res['result'] if rpc else res)['message']
            assert response['contextId']==m['contextId']
            value=response['parts'][1]['data']
            assert value['agent']==recipient
            if isinstance(job,Receipt):assert value['received']==m['messageId']
            return dict(seq=event['seq'],sender=event['sender'],peer=recipient,kind=event['kind'],
                transport='HTTP' if self.network else 'in-process',protocol='A2A',version=VERSION,
                binding=binding,cardUrl=discovery,url=url,request=req,response=res,started=begin,finished=time.time_ns()//1000000)
        except Exception:
            barrier.abort()
            raise
        finally:
            with self.lock:self.tickets.pop(key,None)

    def exchange(self,jobs):
        if not jobs:return []
        campus.start()
        check(len(jobs)<=3 and len(set(s for s,_,_ in jobs))==len(jobs),'最多同时询问三位不同的同学')
        barrier=threading.Barrier(len(jobs))
        try:
            with campus.batches,ThreadPoolExecutor(max_workers=len(jobs)) as executor:
                work=[executor.submit(self.send_one,s,m,job,barrier) for s,m,job in jobs]
                return [f.result() for f in work]
        except Exception:
            check(False,'本机 A2A 消息未获完整回执，本次操作已回滚，请重试',503)

    def invite(self,batch,zone,hour,kind,events):
        jobs=[]
        for x,m in zip(batch,events,strict=True):
            job=Request(x['free'],x['want'],x.get('allowed',True),kind,zone,hour,x.get('minimum',60),x.get('direct',False))
            jobs.append((x['id'],m,job))
        trace=self.exchange(jobs)
        replies=[result_of(e)['message']['parts'][1]['data'] for e in trace]
        return replies,trace

    def notify(self,recipients,event):
        results=[]
        for i in range(0,len(recipients),3):
            jobs=[(s,event,Receipt('',event['kind'])) for s in recipients[i:i+3]]
            results.extend(self.exchange(jobs))
        return results

mesh=Mesh()

