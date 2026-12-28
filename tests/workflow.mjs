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
