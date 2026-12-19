// A local, single-sequence inference worker. No network server or tools.
import {getLlama, LlamaChatSession, ChatMLChatWrapper} from 'node-llama-cpp'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {createReadStream} from 'node:fs'
import {createHash} from 'node:crypto'
const modelFile='LFM2.5-1.2B-Instruct-Q4_K_M.gguf'
const modelPath=fileURLToPath(new URL('./models/'+modelFile,import.meta.url))
const out=data=>process.stdout.write(JSON.stringify(data)+'\n')
const digest=createHash('sha256')
for await(const chunk of createReadStream(modelPath))digest.update(chunk)
if(digest.digest('hex')!=='b1b3de114215d9507409a662a501a631095a479a419584e8a2ded6304b19b4f5')throw Error('Unexpected model digest')
const llama=await getLlama({gpu:false,build:'never',skipDownload:true,usePrebuiltBinaries:true,maxThreads:4,progressLogs:false,logLevel:'disabled'})
const model=await llama.loadModel({modelPath,gpuLayers:0})
const context=await model.createContext({contextSize:2048,threads:4,batchSize:256})
const seq=context.getSequence()
const input=createInterface({input:process.stdin,crlfDelay:Infinity,terminal:false})
out({ready:true,model:modelFile,compute:'CPU',pid:process.pid})
for await (const line of input) {
 let job,session
 try {
  job=JSON.parse(line)
  if(job.close)break
  const start=performance.now()
  await seq.clearHistory()
  session=new LlamaChatSession({contextSequence:seq,chatWrapper:new ChatMLChatWrapper(),
    systemPrompt:job.system,autoDisposeSequence:false})
  const answer=await session.prompt(job.text,{temperature:0.2,topK:30,topP:0.9,seed:12,
    maxTokens:Math.min(220,job.tokens||128),signal:AbortSignal.timeout(26000),
    trimWhitespaceSuffix:true,repeatPenalty:{lastTokens:96,penalty:1.12}})
  out({id:job.id,answer,ms:Math.round(performance.now()-start),model:modelFile})
 }catch(e){out({id:job?.id,error:String(e.message).slice(0,180)})}
 finally{session?.dispose({disposeSequence:false})}
}
await context.dispose()
await model.dispose()
await llama.dispose()
