import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {execute} from '../web/workbench/operation.mjs'
import {config} from '../web/workbench/config.mjs'
const sample=Object.fromEntries(config.fields.map(f=>[f.id,f.value]))
const check=(values={})=>execute({...sample,sample:true,...values},url=>readFile(url))
const result=await check()
assert.ok(result.report!==undefined||result.file)

assert.equal(result.rows[0]['/order/id'],'9007199254740993')
assert.equal(result.rows[0]['/value'],'null')
assert.equal(result.rows[2]['/order/id'],null)
assert.equal((await check({doc:'bad'})).stats['Invalid lines'],1)
await assert.rejects(check({paths:'oops'}))

console.log('Jsonstride workbench checks passed')
