"""Wire-format builders for the A2A 1.0 JSON-RPC and HTTP+JSON bindings."""
from datetime import datetime,timezone
import uuid
import os

BASE='http://127.0.0.1:8001'
DEMO='http://127.0.0.1:3001'
if os.environ.get('TUNTUN_LOOPBACK_PORT'):
    BASE=DEMO='http://127.0.0.1:'+str(int(os.environ['TUNTUN_LOOPBACK_PORT']))
VERSION='1.0'
MODES=['text/plain','application/json']
TERMINAL={'COMPLETED','CANCELED','FAILED','REJECTED'}
ACTIVE={'SUBMITTED','WORKING','INPUT_REQUIRED','AUTH_REQUIRED'}

class Fault(Exception):
    def __init__(self,code,detail):
        super().__init__(detail)
        self.code=code
        self.detail=detail

def require(ok,message='Invalid params',code=-32602):
    if not ok:raise Fault(code,message)

def uid():
    return uuid.uuid4().hex

def timestamp(now):
    return datetime.fromtimestamp(now,timezone.utc).isoformat().replace('+00:00','Z')

def card(peer,root=False):
    path=BASE if root else BASE+'/agents/'+peer
    skills=[
        ('tuntun.draft','整理带饭需求','补齐餐品、公共交接点、时间与虚拟积分，生成待本人核对的草稿。',['谁能帮我带份饭','图书馆门口，十二点半前，给八积分']),
        ('tuntun.visit','逐次授权问答','按对方当前规则应答。楼栋、见面、使用积分需要本人单次决定。',['你有什么爱好？','可以使用8积分吗？']),
        ('tuntun.guide','本机互助指引','查询此豚豚的演示能力。',['你好','你能做什么？'])]
    if peer=='S01':
        skills.append(('tuntun.handoff','带饭卡委托','以 JSON 提交虚拟带饭卡，由本机主人逐步审批。只回传获准的阶段。',['以 JSON part 提交 skill 和 card，见协议文档']))
    return dict(name='豚豚互助 · '+peer,description='本机虚拟同学的豚豚。支持多轮拟卡和来访申请。所有对外承诺都由主人决定。',
        supportedInterfaces=[dict(url=path+'/a2a',protocolBinding='JSONRPC',protocolVersion=VERSION),
                             dict(url=path+'/rest',protocolBinding='HTTP+JSON',protocolVersion=VERSION)],
        version='2.0.0',documentationUrl=DEMO+'/connect',capabilities=dict(streaming=False,pushNotifications=False,extendedAgentCard=False),
        defaultInputModes=MODES,defaultOutputModes=MODES,
        skills=[dict(id=k,name=n,description=desc,tags=['campus','demo',k.split('.')[-1]],examples=examples) for k,n,desc,examples in skills])

def part(data):
    return {'data':data,'mediaType':'application/json'}

def message(text,*,role='ROLE_AGENT',tid=None,context=None,mid=None,data=None):
    parts=[{'text':text}] if text else []
    if data is not None:parts.append(part(data))
    obj=dict(messageId=mid or uid(),role=role,parts=parts)
    if tid:obj['taskId']=tid
    if context:obj['contextId']=context
    return obj

def latest(task):
    return task['status']['state'].removeprefix('TASK_STATE_')

def transition(task,state,reply,now,payload=None):
    m=message(reply,tid=task['id'],context=task['contextId'])
    task.setdefault('history',[]).append(m)
    task['status']=dict(state='TASK_STATE_'+state,message=m,timestamp=timestamp(now))
    if payload is not None:
        task['artifacts']=[dict(artifactId='result-'+task['id'],name='任务卡草稿',parts=[part(payload)])]
    return task

def shorten(task,n=None,artifacts=True):
    require(n is None or type(n) is int and n>=0,'historyLength 必须为非负整数')
    out=dict(task)
    if n is not None:out['history']=task.get('history',[])[-n:] if n else []
    if not artifacts:out.pop('artifacts',None)
    return out

