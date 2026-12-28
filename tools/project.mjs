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
export async function* stream(chunks,paths,{strict=false,maxBytes=4194304,raw=false}={}){
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>4194304||
    !Array.isArray(paths)||typeof strict!=='boolean')throw RangeError('Invalid streaming options')
  run('',...paths)
  if(typeof raw!=='boolean')throw TypeError('Invalid raw option')
  const compiled=raw?api.compile(paths):null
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
      if(compiled){
        try{
          const cells=compiled(text)
          return {line,tokens:cells.map(c=>c.raw),status:cells.map(c=>c.status)}
        }catch(error){if(!(error instanceof SyntaxError))throw error}
      }else{
        const result=run(text,...paths)
        if(result.records.length)return {line,tokens:result.records[0].tokens}
      }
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

// Render selected raw tokens without parsing numbers through a JS double.
export async function* transform(chunks,mapping,{missing='null',...options}={}){
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||!['null','omit','reject'].includes(missing))
    throw TypeError('Invalid projection options')
  const keys=Object.keys(mapping)
  if(!keys.length||keys.some(k=>!k.length||k.length>1024))throw RangeError('Expected named outputs')
  const paths=[...new Set(Object.values(mapping))]
  if(keys.length>32)throw RangeError('Expected at most 32 columns')
  const plan=keys.map(k=>[JSON.stringify(k),paths.indexOf(mapping[k])])
  for await(const item of stream(chunks,paths,{...options,raw:true})){
    if(item.error){yield item;continue}
    const columns=[],absent=[]
    let bytes=0
    for(const [key,index] of plan){
      const value=item.tokens[index]
      if(value===null){
        absent.push(paths[index])
        if(missing!=='null')continue
      }
      // NDJSON source lines cannot contain literal LF. Remove surplus CR whitespace.
      const field=key+':'+(value??'null').replaceAll('\r',' ')
      bytes+=new TextEncoder().encode(field).length+1
      if(bytes>33554430)throw RangeError('Projected line exceeds 32 MiB')
      columns.push(field)
    }
    if(absent.length&&missing==='reject'){
      if(options.strict)throw Error('Missing path at line '+item.line)
      yield {line:item.line,error:'missing path',paths:[...new Set(absent)]}
    }else yield {line:item.line,json:'{'+columns.join(',')+'}'}
  }
}
