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

{
  const src=' { "é": 9007199254740993, "a/b": [1.00, true] } '
  const changed=lib.replace(src,[{path:'/a~1b/1',expected:'true',value:'null'},{path:'/é',value:'1e+12'}])
  assert.equal(changed,' { "é": 1e+12, "a/b": [1.00, null] } ')
  assert.throws(()=>lib.replace(src,[{path:'/é',expected:'0',value:'1'}]),/Stale/)
  assert.throws(()=>lib.replace(src,[{path:'/a~1b',value:'[]'},{path:'/a~1b/0',value:'1'}]),/overlap/)
  assert.throws(()=>lib.replace(src,[{path:'/missing',value:'1'}]))
  assert.throws(()=>lib.replace(src,[{path:'/é',value:'invalid'}]))
}

{
  const fields=['/x','/nested/first','/nested/second','/x','/absent','/nested']
  const project=lib.compile(fields)
  for(let i=0;i<400;i++){
    const object={x:i, nested:{first:'z'.repeat(i%96)+(i%5?'':'東京'),second:[i,null,true]},
                  spare:{child:{flag:false,value:-0.125}}}
    const text=JSON.stringify(object,null,i%3)
    const result=project(text), bytes=new TextEncoder().encode(text)
    for(const [k,path] of fields.entries()){
      if(path==='/absent'){assert.equal(result[k].status,-1);continue}
      const scalar=lib.select(text,path)
      assert.equal(result[k].raw,scalar)
      assert.equal(new TextDecoder().decode(bytes.slice(result[k].start,result[k].end)),scalar)
    }
  }
  assert.equal(project('{"x":1,"x":2}')[0].raw,'1')
  assert.equal(project('{"x":-0.120e+12}')[0].raw,'-0.120e+12')
  assert.equal(project('{"x":9007199254740993}')[0].raw,'9007199254740993')
  assert.equal(project('{"\\u0078":"\\n"}')[0].raw,'"\\n"')
  assert.equal(project('{"nested":1}')[1].status,-3)
  for(const bad of ['1e+','01','1.','true false','[1,]','{"a":1,}','"\\q"','"raw\nline"'])
    assert.throws(()=>project('{"x":1,"other":'+bad+'}'),SyntaxError)
  const stream=project.openBytes(64)
  assert.equal(stream.read(Uint8Array.of(34,255,34)),null)
  lib.compile(['/z'])('{"z":"'+'w'.repeat(200000)+'"}')
  assert.equal(stream.read(new TextEncoder().encode('{"x":"👋"}')).tokens[0],'"👋"')
  stream.close()
  stream.close()
  assert.throws(()=>stream.read(new Uint8Array()),/Closed/)
}
console.log('400 multi-field differential cases and malformed sibling checks passed')
