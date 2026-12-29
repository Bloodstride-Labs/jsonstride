import assert from 'node:assert/strict'
import { load } from '../node.mjs'

const api = await load()
const invoice = '{"order/id":9007199254740993,"items":[{"qty":2}]}'
// Keep the original number token as text until it is converted to BigInt.
const id = api.select(invoice, '/order~1id')
assert.equal(BigInt(id), 9007199254740993n)
assert.equal(api.select(invoice, '/items/0/qty'), '2')
console.log(id)
