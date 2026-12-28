import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createJsonstride} from '../web/jsonstride.mjs'
const lib=await createJsonstride(await readFile(new URL('../web/jsonstride.wasm',import.meta.url)))
assert.equal(lib.select('{"x":[1,{"a/b":9007199254740993}]}','/x/1/a~1b'),'9007199254740993')
assert.equal(lib.select('{"":{"~": null}}','//~0'),'null')
assert.equal(lib.compact(' { "x" : "a b", "q": "\\\"" } '),'{"x":"a b","q":"\\\""}')
for(const doc of ['[1,]','{"a":1,}', 'false 2','"bad','01','   '])assert.equal(lib.valid(doc),false,doc)
assert.throws(()=>lib.select('{"x":1,"y":}','/x'))
assert.throws(()=>lib.select('[42]','/00'))
for(let i=0;i<200;i++){
  const value={id:i,msg:'東京 '+i+' / ~',ok:i%2===0}
  const src=JSON.stringify({a:[0,value]},null,2)
  assert.equal(lib.select(src,'/a/1',true),JSON.stringify(value))
  assert.equal(lib.select(src,'/a/1/id'),String(i))
}

console.log('Jsonstride checks passed')

{
  const paths=['','/a','/a/0','/a/1','/a/2','/a/3','/a~1b/','/a/0']
  const run=lib.compile(paths)
  for(const input of [' {"a": [ 12345678901234567890, "a\\tb",null ], "a/b":{"":0}} ', '{"a":[true]}']){
    const result=run(input)
    paths.forEach((key,i)=>{
      let value=null
      try{value=lib.select(input,key)}catch{}
      assert.equal(result[i].raw,value)
    })
  }
  assert.throws(()=>run('{"a":[1]} trailing'))
  assert.throws(()=>lib.compile(['/bad~2']))
}
