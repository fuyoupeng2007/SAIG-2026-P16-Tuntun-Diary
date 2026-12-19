"""Supervise one project-local, offline CPU model on private standard I/O."""
import json
import os
from pathlib import Path
import queue
import subprocess
import threading
import uuid
import shutil
import time

ROOT=Path(__file__).resolve().parents[1]
MODEL='LFM2.5-1.2B-Instruct-Q4_K_M.gguf'

class Offline:
    def __init__(self):
        self.proc=None
        self.lock=threading.Lock()
        self.info={'status':'off','model':MODEL,'compute':'CPU'}
        self.count=0

    @staticmethod
    def read(proc,answers):
        try:
            for line in proc.stdout:
                try:
                    r=json.loads(line)
                except ValueError:
                    continue
                if isinstance(r,dict):answers.put(r)
        finally:answers.put({'error':'worker stopped'})

    def _boot(self):
        if self.proc and self.proc.poll() is None and self.info['status']=='ready':return
        self.info={'status':'loading','model':MODEL,'compute':'CPU'}
        if not (ROOT/'agent'/'models'/MODEL).is_file():
            self.info['status']='missing'
            raise RuntimeError('本机模型文件缺失')
        exe=shutil.which('node.exe') or shutil.which('node')
        if not exe:raise RuntimeError('Node 未安装')
        env={k:v for k,v in os.environ.items() if k.upper() in (
            'SYSTEMROOT','WINDIR','PATH','PATHEXT','PROCESSOR_ARCHITECTURE','COMSPEC','NUMBER_OF_PROCESSORS','SYSTEMDRIVE')}
        env.update(TEMP=str(ROOT/'.cache'),TMP=str(ROOT/'.cache'),HOME=str(ROOT/'.cache'),
                   USERPROFILE=str(ROOT/'.cache'),NODE_COMPILE_CACHE=str(ROOT/'.cache/node-compile-cache'))
        self.answers=queue.Queue()
        with (ROOT/'.cache'/'inference.log').open('a',encoding='utf8') as err:
            self.proc=subprocess.Popen([exe,'worker.mjs'],cwd=ROOT/'agent',stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                stderr=err,encoding='utf8',errors='replace',env=env,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
        threading.Thread(target=self.read,args=(self.proc,self.answers),daemon=True).start()
        first=self.answers.get(timeout=50)
        if not first.get('ready') or first.get('model')!=MODEL:
            raise RuntimeError('本机模型加载失败，请查看 .cache/inference.log')
        self.info={'status':'ready','model':MODEL,'compute':first['compute']}

    def _stop(self):
        p=self.proc
        self.proc=None
        if p is not None:
            try:p.stdin.close()
            except OSError:pass
            try:p.wait(timeout=2)
            except subprocess.TimeoutExpired:p.kill();p.wait()
            p.stdout.close()

    def start(self):
        with self.lock:
            try:self._boot()
            except (RuntimeError,OSError,queue.Empty):
                self._stop()
                if self.info['status']!='missing':self.info['status']='error'

    def stop(self):
        with self.lock:
            self._stop()
            self.info['status']='off'

    def describe(self):
        d={**self.info,'calls':self.count}
        if d['status']=='ready' and (not self.proc or self.proc.poll() is not None):d['status']='off'
        return d

    def ask(self,system,text,tokens=112):
        if not self.lock.acquire(timeout=12):raise RuntimeError('本机豚豚正在回复另一条消息，请稍后再问。')
        try:
            self._boot()
            key=uuid.uuid4().hex
            req={'id':key,'text':text,'system':system,'tokens':tokens}
            self.proc.stdin.write(json.dumps(req,ensure_ascii=False)+'\n')
            self.proc.stdin.flush()
            answer=self.answers.get(timeout=36)
            if 'error' in answer or answer.get('id')!=key or not answer.get('answer'):
                raise RuntimeError('本机模型没有返回有效答复')
            self.count+=1
            return dict(text=answer['answer'],ms=answer['ms'],model=MODEL)
        except (OSError,queue.Empty,RuntimeError) as exc:
            self._stop()
            self.info['status']='error'
            raise RuntimeError('本机模型未能完成推理，未使用任何在线替代服务。') from exc
        finally:self.lock.release()

runtime=Offline()

