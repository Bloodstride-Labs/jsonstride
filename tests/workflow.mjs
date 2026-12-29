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

import {transform} from '../tools/project.mjs'
{
  const data=[new TextEncoder().encode('{"a":{"n":9007199254740993,"b":null}}\nbad\n{"a":{"n":1e+02}}')]
  const mapped={id:'/a/n',alias:'/a/n',name:'/a/b'}
  const result=[]
  for await(const row of transform(data,mapped,{missing:'omit'}))result.push(row)
  assert.equal(result[0].json,'{"id":9007199254740993,"alias":9007199254740993,"name":null}')
  assert.equal(result[1].error,'invalid JSON')
  assert.equal(result[2].json,'{"id":1e+02,"alias":1e+02}')
  await assert.rejects(async()=>{for await(const row of transform([new TextEncoder().encode('{}')],mapped,{missing:'reject',strict:true}))void row},/Missing/)
}

import {validateStream} from '../tools/project.mjs'
{
  const rules=[{path:'/id',type:'number'},{path:'/tag',type:'string',nullable:true},{path:'/extra',type:'array',optional:true}]
  const input=new TextEncoder().encode('{"id":9007199254740993,"tag":null}\n{"id":"sensitive","extra":null}\nbad\n{"id":1,"tag":"ok"}')
  const result=[]
  for await(const row of validateStream([input],rules))result.push(row)
  assert.deepEqual(result[0].tokens,['9007199254740993','null',null])
  assert.deepEqual(result[1].errors.map(x=>x.actual),['string','missing','null'])
  assert.ok(!JSON.stringify(result[1]).includes('sensitive'))
  assert.equal(result[3].line,4)
  await assert.rejects(async()=>{for await(const row of validateStream([input],rules,{maxRejects:1}))void row},/line 3/)
}

import {auditStream} from '../tools/project.mjs'
{
  const raw=new TextEncoder().encode('{"x":null}\n{"x":9007199254740993}\n{}\n\nwrong\n{"x":"private"}\n{}')
  const r=await auditStream([raw],['/x'],{samples:1})
  assert.deepEqual([r.valid,r.rejected,r.failures[0].line],[5,1,5])
  assert.deepEqual(r.fields[0].firstChange,{line:6,kind:'string'})
  assert.deepEqual(r.fields[0].missingLines,[3])
  assert.deepEqual([r.fields[0].counts.missing,r.fields[0].counts.null],[2,1])
  assert.ok(!JSON.stringify(r).includes('private'))
}

// Keep the README example executable from a fresh checkout.
await import('../examples/first-run.mjs')

{
  const {coalesceStream}=await import('../tools/project.mjs')
  const map={key:['/v2/id','/id'],place:['/city']}
  const input=new TextEncoder().encode('{"id":9007199254740993,"city":"東京"}\n{"v2":{"id":null},"id":2}\n{"id":3,"v2":{"id":4}}\n{}\nbad')
  async function collect(opts){
    const out=[]
    for await(const row of coalesceStream([input.slice(0,34),input.slice(34)],map,opts))out.push(row)
    return out
  }
  const rows=await collect({missing:'omit'})
  assert.equal(rows[0].json,'{"key":9007199254740993,"place":"東京"}')
  assert.equal(rows[1].json,'{"key":null}')
  assert.equal(rows[2].sources[0],'/v2/id')
  assert.equal(rows[3].json,'{}')
  assert.equal(rows[4].line,5)
  const strict=await collect({conflict:'reject',skipNull:true})
  assert.equal(strict[1].json,'{"key":2,"place":null}')
  assert.deepEqual(strict[2].issues,[{name:'key',reason:'conflict'}])
  await assert.rejects(collect({missing:'reject',strict:true}),/line 2/)
  await assert.rejects(collect({signal:AbortSignal.abort()}),{name:'AbortError'})
}

{
  const input=new TextEncoder().encode('\uFEFF{"a":"東京"}\r\n  \n{"a":1e+4}\n{}\n{"a":null}')
  for(let i=0;i<=input.length;i++){
    const rows=await read([input.subarray(0,i),new Uint8Array(),input.subarray(i)],{raw:true,maxBytes:64})
    assert.deepEqual(rows.map(r=>[r.line,r.tokens[0]]),[[1,'"東京"'],[3,'1e+4'],[4,null],[5,'null']])
  }
  const raw=await read([new TextEncoder().encode('12345\n12\n3')],{raw:true,maxBytes:2})
  assert.equal(raw[0].error,'record too large')
  assert.equal(raw[2].line,3)
  const invalid=await read([Uint8Array.of(255,10,123,125)],{raw:true})
  assert.equal(invalid[0].error,'invalid UTF-8')
  assert.deepEqual(invalid[1].tokens,[null])
}
