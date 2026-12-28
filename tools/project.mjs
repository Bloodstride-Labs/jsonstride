import {readFile,stat} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {createJsonstride} from '../web/jsonstride.mjs'
const api=await createJsonstride(await readFile(new URL('../web/jsonstride.wasm',import.meta.url)))

export function run(text,...paths){
  if(!paths.length||paths.length>32||new Set(paths).size!==paths.length||
     paths.some(path=>typeof path!=='string'||(path!==''&&!path.startsWith('/'))||/~(?![01])/.test(path)||
       path.split('/').length>129||Buffer.byteLength(path)>16384))
    throw RangeError('Supply 1 to 32 distinct JSON Pointer paths')
  const records=[],errors=[]
  let bytes=0
  const lines=text.split(/\r?\n/)
  if(lines.length>100001)throw RangeError('Too many lines')
  if(lines.length*paths.length>500000)throw RangeError('Too many requested cells')
  for(const [i,line] of lines.entries()){
    if(!line.trim())continue
    if(!api.valid(line)){
      errors.push({line:i+1,reason:'invalid JSON or parser limit'})
      continue
    }
    const tokens=paths.map(path=>{
      let token
      try{token=api.select(line,path,true)}catch(error){
        if(error.code!==-1&&error.code!==-3)throw error
        return null
      }
      bytes+=Buffer.byteLength(token)
      if(bytes>32*1024*1024)throw RangeError('Projected tokens exceed 32 MiB')
      return token
    })
    records.push({line:i+1,tokens})
  }
  return {paths,records,errors}
}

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
