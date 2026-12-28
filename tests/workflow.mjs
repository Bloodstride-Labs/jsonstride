import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {run} from '../tools/project.mjs'
const raw=await readFile(new URL('../examples/input.ndjson',import.meta.url))
const input=new TextDecoder("utf-8",{fatal:true}).decode(raw)

const r=run(input,'/order/id','/status')
assert.deepEqual(r.records.map(x=>x.tokens),[['9007199254740993','"sent"'],['"001"','null'],[null,null]])
assert.equal(run('{"a/b":3}\n\nbad','/a~1b').errors[0].line,3)
assert.throws(()=>run(input,'bad'))
assert.throws(()=>run(input,'/z~3'))

console.log('jsonstride workflow checks passed')

const {stream}=await import('../tools/project.mjs')
const bytes=new TextEncoder().encode('{"a":"北"}\r\nbad\n\n{"a":9007199254740993}')
async function read(chunks,options){
  const result=[]
  for await(const row of stream(chunks,['/a'],options))result.push(row)
  return result
}
for(let i=0;i<=bytes.length;i++){
  const rows=await read([bytes.subarray(0,i),bytes.subarray(i)],{maxBytes:64})
  assert.deepEqual(rows,[{line:1,tokens:['"北"']},{line:2,error:'invalid JSON'},{line:4,tokens:['9007199254740993']}])
}
await assert.rejects(read([bytes],{strict:true}),/Line 2/)
assert.equal((await read([bytes],{maxBytes:3}))[0].error,'record too large')
assert.equal((await read([Uint8Array.of(255)]))[0].error,'invalid UTF-8')
