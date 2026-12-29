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
export function stream(chunks,paths,options){
  return readLines(chunks,()=>({paths}),options)
}

// Project directly in the line reader to keep one async yield per record.
async function* readLines(chunks,setup,{strict=false,maxBytes=4194304,raw=false}={}){
  const {paths,render,signal}=setup()
  if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>4194304||
    !Array.isArray(paths)||typeof strict!=='boolean')throw RangeError('Invalid streaming options')
  run('',...paths)
  if(typeof raw!=='boolean')throw TypeError('Invalid raw option')
  const decode=new TextDecoder('utf-8',{fatal:true})
  let buf,used=0,over=false,line=0
  const reader=raw?api.compile(paths).openBytes(maxBytes):null
  const scratch=render?{tokens:new Array(paths.length)}:undefined
  function finish(doc){
    signal?.throwIfAborted()
    line++
    let reason=over?'record too large':null
    used=0
    over=false
    if(!reason){
      if(reader){
        if(doc[0]===239&&doc[1]===187&&doc[2]===191)doc=doc.subarray(3)
        if(!doc.length)return null
        const result=reader.read(doc,scratch)
        if(result)return render?render(line,result.tokens):{line,tokens:result.tokens,status:result.status}
      }
      let text
      try{text=decode.decode(doc)}catch{reason='invalid UTF-8'}
      if(!reason){
        if(!text.trim())return null
        if(!reader){
          const result=run(text,...paths)
          if(result.records.length)return {line,tokens:result.records[0].tokens}
        }
        reason='invalid JSON'
      }
    }
    if(strict)throw Error('Line '+line+': '+reason)
    return {line,error:reason}
  }
  try{
    for await(const chunk of chunks){
      if(!(chunk instanceof Uint8Array))throw TypeError('Expected UTF-8 bytes')
      let start=0
      while(start<chunk.length){
        const newline=chunk.indexOf(10,start)
        const end=newline<0?chunk.length:newline
        const length=end-start
        if(used+length>maxBytes)over=true
        if(!over&&(used||newline<0)){
          buf??=new Uint8Array(maxBytes)
          buf.set(chunk.subarray(start,end),used)
          used+=length
        }
        if(newline<0)break
        const row=finish(over?null:used?buf.subarray(0,used):chunk.subarray(start,end))
        if(row)yield row
        start=end+1
      }
    }
    if(over||used){const row=finish(over?null:buf.subarray(0,used));if(row)yield row}
  }finally{reader?.close()}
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

// Inspect token kinds without parsing numeric values into floating point.
export async function* validateStream(chunks,fields,{maxBytes=4194304,maxRejects=Infinity}={}){
  const kinds=['string','number','boolean','object','array']
  if(!Array.isArray(fields)||!fields.length||fields.length>32||
     (maxRejects!==Infinity&&(!Number.isSafeInteger(maxRejects)||maxRejects<0)))
    throw RangeError('Expected 1 to 32 field rules and a nonnegative rejection budget')
  const rules=Array.from(fields,({path,type,optional=false,nullable=false})=>{
    if(typeof path!=='string'||!kinds.includes(type)||typeof optional!=='boolean'||typeof nullable!=='boolean')
      throw TypeError('Invalid field rule')
    return {path,type,optional,nullable}
  })
  function kind(token){
    if(token===null)return 'missing'
    if(token==='null')return 'null'
    if(token[0]==='"')return 'string'
    if(token[0]==='{')return 'object'
    if(token[0]==='[')return 'array'
    if(token==='true'||token==='false')return 'boolean'
    return 'number'
  }
  let rejected=0
  for await(const item of stream(chunks,rules.map(r=>r.path),{raw:true,maxBytes})){
    const errors=[]
    if(item.error)errors.push({reason:item.error})
    else rules.forEach(({path,type,optional,nullable},i)=>{
      const actual=kind(item.tokens[i])
      if(actual===type||optional&&actual==='missing'||nullable&&actual==='null')return
      errors.push({path,expected:type,actual})
    })
    if(errors.length){
      if(++rejected>maxRejects)throw RangeError('Rejection budget exceeded at line '+item.line)
      yield {line:item.line,errors}
    }else yield {line:item.line,tokens:item.tokens}
  }
}

export async function auditStream(chunks,paths,{maxBytes=4194304,samples=5,signal}={}){
  if(!Number.isInteger(samples)||samples<0||samples>100)throw RangeError('Expected 0 to 100 diagnostic line numbers')
  if(!Array.isArray(paths))throw TypeError('Expected pointers')
  const requested=paths.slice()
  const fields=requested.map(path=>({path,counts:{missing:0,null:0,string:0,number:0,boolean:0,array:0,object:0},
    firstChange:null,firstKind:null,missingLines:[]}))
  let valid=0,rejected=0
  const failures=[]
  signal?.throwIfAborted()
  for await(const item of stream(chunks,requested,{maxBytes,raw:true})){
    signal?.throwIfAborted()
    if(item.error){
      rejected++
      if(failures.length<samples)failures.push({line:item.line,reason:item.error})
      continue
    }
    valid++
    for(let i=0;i<fields.length;i++){
      const f=fields[i],value=item.tokens[i]
      const type=value===null?'missing':value==='null'?'null':value[0]==='"'?'string':
        value[0]==='['?'array':value[0]==='{'?'object':
        value==='true'||value==='false'?'boolean':'number'
      f.counts[type]++
      if(type==='missing'&&f.missingLines.length<samples)f.missingLines.push(item.line)
      if(type==='missing'||type==='null')continue
      f.firstKind??=type
      if(type!==f.firstKind&&!f.firstChange)f.firstChange={line:item.line,kind:type}
    }
  }
  return {valid,rejected,failures,fields}
}

// A schema transition can temporarily expose either the old or new pointer.
export function coalesceStream(chunks,mapping,options={}){
  return readLines(chunks,()=>coalescer(mapping,options),{...options,raw:true})
}

function coalescer(mapping,{skipNull=false,conflict='first',missing='null',signal,strict=false}){
  if(!mapping||typeof mapping!=='object'||Array.isArray(mapping)||
     typeof skipNull!=='boolean'||!['first','reject'].includes(conflict)||
     !['omit','reject','null'].includes(missing))throw TypeError('Invalid coalescing options')
  const names=Object.keys(mapping)
  if(!names.length||names.length>32)throw RangeError('Use 1 to 32 output fields')
  const prefixes=names.map(name=>JSON.stringify(name)+':')
  const keys=new Map(),paths=[]
  const plan=names.map(name=>{
    const choices=mapping[name]
    if(!name||name.length>1024||!Array.isArray(choices)||!choices.length||choices.length>32)
      throw TypeError('Use nonempty output names and pointer lists')
    return Array.from(choices,path=>{
      if(!keys.has(path)){keys.set(path,paths.length);paths.push(path)}
      return keys.get(path)
    })
  })
  if(paths.length>32)throw RangeError('Use at most 32 distinct pointers')
  signal?.throwIfAborted()
  return {paths,signal,render(line,tokens){
    const issues=[],sources=new Array(names.length)
    let json='{',comma=''
    for(let i=0;i<names.length;i++){
      const choices=plan[i]
      let chosen=-1,collision=false
      for(let k=0;k<choices.length;k++){
        const j=choices[k],value=tokens[j]
        if(value===null||(skipNull&&value==='null'))continue
        if(chosen<0){
          chosen=j
          if(conflict==='first')break
        }else if(value!==tokens[chosen])collision=true
      }
      sources[i]=chosen<0?null:paths[chosen]
      if(collision)issues.push({name:names[i],reason:'conflict'})
      if(chosen<0){
        if(missing==='reject')issues.push({name:names[i],reason:'missing'})
        if(missing==='omit')continue
      }
      const token=chosen<0?'null':tokens[chosen]
      json+=comma+prefixes[i]+(token.includes('\r')?token.replaceAll('\r',' '):token)
      comma=','
      if(json.length>33554430)throw RangeError('Projected line exceeds 32 MiB')
    }
    // Three bytes per UTF-16 code unit is a conservative upper bound.
    if(json.length>11184810&&new TextEncoder().encode(json).length>33554430)
      throw RangeError('Projected line exceeds 32 MiB')
    if(issues.length){
      if(strict)throw Error('Field migration failed at line '+line)
      return {line,error:'field migration',issues}
    }
    return {line,json:json+'}',sources}
  }}
}
