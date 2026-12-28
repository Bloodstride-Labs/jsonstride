# Jsonstride

Select nested values with JSON Pointer and compact JSON without rounding large identifiers. The Blood implementation runs natively and through WebAssembly.

[Live example](https://bloodstride-labs.vercel.app/jsonstride) · [C header](jsonstride.h) · [Kernel](native/lib.blood) · [Contribute](CONTRIBUTING.md)

## Quickstart

Use Node 22 or newer. The WebAssembly module is included.

```sh
git clone https://github.com/Bloodstride-Labs/jsonstride.git
cd jsonstride
node tests/check.mjs
```

Save as example.mjs in the repo root and run `node example.mjs`.

```js
import {readFile} from 'node:fs/promises'
import {createJsonstride} from './web/jsonstride.mjs'
const lib = await createJsonstride(await readFile('./web/jsonstride.wasm'))
const doc = '{"orders":[{"id":9007199254740993}]}'
console.log(lib.select(doc, '/orders/0/id')) // '9007199254740993'
console.log(lib.compact('[ 1, "a b" ]')) // '[1,"a b"]'
```

### Read a large integer exactly

Keep the selected token as text until you know its type. Converting
`9007199254740993` through Number rounds it. Only pass a bare integer to
BigInt. A quoted identifier still includes its JSON quotes.

Save this as `check-example.mjs` at the repository root and run
`node check-example.mjs`.

```js
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createJsonstride} from './web/jsonstride.mjs'
const lib = await createJsonstride(await readFile('./web/jsonstride.wasm'))
const doc = '{"number":9007199254740993,"label":"9007199254740993"}'
const token = lib.select(doc, '/number')
const quoted = lib.select(doc, '/label')
const integer = /^-?(?:0|[1-9][0-9]*)$/
assert.match(token, integer)
assert.equal(BigInt(token), 9007199254740993n)
assert.doesNotMatch(quoted, integer)
assert.equal(quoted, '"9007199254740993"')
assert.equal(JSON.parse(quoted), token)
```

## Input and error handling

select(text, pointer, compact) returns JSON text. Numbers and escapes retain their spelling. Use ~1 for a slash and ~0 for a tilde in a key. Array indexes start at zero and may not have leading zeros. The first duplicate object key wins. The full document must be valid. Input is limited to 4 MiB, with at most 128 pointer segments and 16 KiB of pointer text. URI fragments are unsupported.

The JavaScript binding throws on bad inputs. The native API returns a negative status for malformed input or insufficient output space. Discard partial output on failure. For js_select pass the document and pointer as UTF-8, a compact flag and an output buffer as large as the input. Check the returned byte count before slicing. The empty pointer selects the root.

## Browser

Run `python -m http.server 8000 --bind 127.0.0.1 --directory web` and open <http://127.0.0.1:8000/>. In a browser import the adapter and call `await createJsonstride()` without a file argument. The demo processes data locally.

[Native build and test commands](CONTRIBUTING.md#verify-a-checkout) · [MIT license](LICENSE)
