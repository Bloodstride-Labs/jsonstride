import assert from 'node:assert/strict'
import {load} from '@bloodstride-labs/jsonstride'
const api=await load()
assert.equal(api.select('{"id":9007199254740993}','/id'),'9007199254740993')
import {run} from '@bloodstride-labs/jsonstride/workflow'
assert.equal(typeof run,'function')
