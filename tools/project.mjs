import {processData} from '../web/workbench/bridge.mjs'
import {readFile,stat} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createJsonstride} from '../web/jsonstride.mjs'
const api=await createJsonstride(await readFile(new URL('../web/jsonstride.wasm',import.meta.url)))

export const run=(...args)=>processData(api,...args)

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [source,...options]=process.argv.slice(2)
    if(!source)throw Error('Usage: node tools/project.mjs INPUT /order/id /status')
    const info=await stat(source)
    if(!info.isFile()||info.size>8*1024*1024)throw Error('Expected a regular file within the size limit')
    const raw=await readFile(source)
    if(raw.length>8*1024*1024)throw Error('File grew beyond the size limit')
    const input=new TextDecoder("utf-8",{fatal:true}).decode(raw)
    console.log(JSON.stringify(run(input,...options)))
  }catch(error){
    console.error(error.message)
    process.exitCode=1
  }
}

// Backpressure follows the consumer. Only one record and the current chunk
// are retained. Oversize records are discarded until the next newline.
export async function* stream(chunks,paths,{strict=false,maxBytes=4194304}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>4194304||
    !Array.isArray(paths)||typeof strict!=='boolean')throw RangeError('Invalid streaming options')
  run('',...paths)
  const buf=new Uint8Array(maxBytes)
  const decode=new TextDecoder('utf-8',{fatal:true})
  let used=0,over=false,line=0
  function finish(){
    line++
    let reason=over?'record too large':null
    let text
    if(!over){
      try{text=decode.decode(buf.subarray(0,used))}catch{reason='invalid UTF-8'}
    }
    used=0
    over=false
    if(!reason){
      if(!text.trim())return null
      const result=run(text,...paths)
      if(result.records.length)return {line,tokens:result.records[0].tokens}
      reason='invalid JSON'
    }
    if(strict)throw Error('Line '+line+': '+reason)
    return {line,error:reason}
  }
  for await(const chunk of chunks){
    if(!(chunk instanceof Uint8Array))throw TypeError('Expected UTF-8 bytes')
    for(const b of chunk){
      if(b===10){const row=finish();if(row)yield row}
      else if(used===maxBytes)over=true
      else buf[used++]=b
    }
  }
  if(over||used){const row=finish();if(row)yield row}
}
