# Jsonstride

Select nested values with JSON Pointer and compact JSON without rounding large identifiers. The Blood implementation runs natively and through WebAssembly.

[Live example](https://bloodstride-labs.vercel.app/jsonstride) · [C header](jsonstride.h) · [Kernel](native/lib.blood) · [Contribute](CONTRIBUTING.md)

**Try it offline** · [Read an exact invoice ID](examples/first-run.mjs) · [Find an open starter task](https://github.com/Bloodstride-Labs/jsonstride/issues?q=is%3Aissue+is%3Aopen+no%3Aassignee+-linked%3Apr+label%3A%22good+first+issue%22)

Escape a slash in a JSON Pointer and preserve integers beyond the safe JavaScript range. From this checkout with Node.js 22+, run `node examples/first-run.mjs`. Expect `9007199254740993`.

**[Open the workbench · Extract fields from JSON logs](https://jsonstride.vercel.app/workbench/)**

Turn newline-delimited events into an exact-token table. Keep identifiers larger than JavaScript’s safe integer range and locate invalid records. Paste one JSON document per line. Use one JSON Pointer per field. A dash means the path was missing. The JSON null token is shown literally. Limit 1 MiB.

For a local preview, run `python -m http.server 8000 --bind 127.0.0.1 --directory web` from this checkout and open [the local workbench](http://127.0.0.1:8000/workbench/). Run `node tests/workbench.mjs` to exercise the sample and error cases.

## JSON field projection benchmark

234 USGS records · 6 candidate paths · 3 output fields. On this workload, Jsonstride delivered **1.21× the throughput of JSON.parse + stringify** and 8.60× that of the previous build. It finished ahead of the reference in 72 of 90 rotating-order rounds.

| Implementation | Median per pass |
| --- | ---: |
| Jsonstride | 2.980 ms |
| JSON.parse + stringify | 3.615 ms |
| Previous Jsonstride | 25.634 ms |

Jsonstride reads NDJSON bytes and preserves numeric tokens. The JavaScript reference starts from decoded text, parses each record, selects the fields and serializes the result. Both returned the same values on this feed. Results are specific to these inputs on a Windows x64 laptop with an Intel Core i5-13420H. [Reproduce the benchmark and inspect all samples](https://github.com/Bloodstride-Labs/.github/tree/main/benchmarks/field/optimized).

## Extract columns from newline-delimited JSON without rounding IDs

Project nested log fields into a table of exact JSON tokens. Keep per-line diagnostics for invalid records and distinguish a missing path from an explicit null.

~~~sh
node tools/project.mjs examples/input.ndjson /order/id /status
~~~

Run from the repository root with Node.js 22 or newer. The result goes to standard output. Redirect it to a new file to use it in another tool. The command accepts regular files up to 8 MiB. Supply one or more JSON Pointer paths. A JSON null appears as the string "null" in tokens. A missing or inapplicable path is a null slot. Blank lines are skipped. Inspect errors before using partial results. Limit each line to 4 MiB, the projection to 500,000 cells and selected token data to 32 MiB.

Import the named function `run` from `./tools/project.mjs` for programmatic use. See [the workflow tests](tests/workflow.mjs) for input and output examples.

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

## Install a local release candidate

Use Node.js 22+ and npm. From this checkout run `npm pack --ignore-scripts`. In a separate project install the resulting file with `npm install --offline --ignore-scripts /path/to/package.tgz`, replacing the path with the printed tarball name. The package is marked private to prevent accidental publication. No registry release is implied.

~~~js
import {load} from '@bloodstride-labs/jsonstride'
const api = await load()
console.log(Object.keys(api))
~~~

The workflow subpath exports run for the file workflow. Use `python tests/package_check.py` for a clean offline installation and consumer check.

## Stream NDJSON with backpressure

Import stream from the workflow module and pass a Node file stream plus JSON pointers, for example `for await (const row of stream(createReadStream('events.ndjson'), ['/id'])) console.log(row)`. Each nonblank record yields a physical line number with either exact tokens or a diagnostic. A final newline is optional. Supply {strict:true} to stop on the first error. maxBytes defaults to 4 MiB including any carriage return. Oversized lines are skipped without accumulating their remaining bytes. Previously yielded results remain provisional until the stream completes.

## Reuse a JSON Pointer plan

Compile once with `const read = api.compile(['/order/id','/order/total'])` and call `read(jsonText)` for each document. The Blood kernel validates the document once and resolves shared prefixes once. It can scan sibling fields separately. Success returns status 0, original token text and half-open UTF-8 byte offsets. Negative status and null raw indicate a lookup failure. A JSON null is returned as the string `null`. Malformed documents throw. Plans support 1–32 paths, up to 128 levels each, and documents up to 4 MiB.

## Reshape NDJSON while preserving numeric spelling

Import transform from the workflow entry point. Call `transform(byteChunks,{id:'/event/id',payload:'/event/body'},{missing:'reject'})` as an async iterator. Each result carries its source line and a JSON string or an error. Duplicate source paths share one compiled lookup. Write the string directly to retain large integers and decimal spelling. Missing paths become null by default, or choose omit or reject. Explicit JSON null survives all three policies. Strict mode stops on the first rejection. The source record limit is 4 MiB and projected lines are capped at 32 MiB.

## Edit selected JSON values without reserializing the file

Call `api.replace(text,[{path:'/invoice/paid',expected:'false',value:'true'}])`. Paths use JSON Pointer. Values and optional expected tokens use raw JSON syntax, so large integers and untouched whitespace survive. Blood resolves all paths against the original document. Missing paths, stale expectations, invalid JSON and overlapping edits reject the entire operation. Use up to 32 nonoverlapping replacements and a 4 MiB result. Use unique object keys and verify the returned string before saving it.

## Validate records without changing number precision

From the workflow entry point, iterate `validateStream(chunks,[{path:'/id',type:'number'},{path:'/note',type:'string',optional:true,nullable:true}])`. Rules use distinct pointers and string, number, array, boolean or object types. Optional allows missing paths and nullable allows explicit null. Accepted tokens retain their original spelling. Rejected rows report line numbers and expected and actual kinds without returning field values. Use maxRejects to cap the number of rejected records. This validates selected fields, not a full JSON Schema.

## Audit NDJSON field drift

Use `await auditStream(chunks,['/id','/user/name'],{samples:5})` from the workflow entry point. One compiled Blood pointer plan drives the feed. Each field reports missing and null counts separately, token kinds, the first non-null type change and bounded missing-line samples. Invalid records have separate rejection counts. Blank lines are ignored but physical line numbers remain intact. No source field values appear in the report.

## Read two versions of a log schema together

Import coalesceStream from the workflow module. Map each output to an ordered list of JSON Pointers. A compiled Blood projection reads up to 32 distinct paths per record.

~~~js
for await (const row of coalesceStream(chunks, {id:['/v2/id','/id']}, {conflict:'reject'})) {
  if (row.error) console.warn(row.line, row.error)
  else console.log(row.json, row.sources)
}
~~~

Explicit null wins over later candidates by default. Use skipNull to fall through instead. Missing outputs can use null, omit or reject. Reject mode for conflicts compares raw token spellings, so 1 and 1.0 differ. The sources array names the selected pointer for each output in mapping order. Numbers retain their original digits. Set strict to throw on a rejected line. An AbortSignal can stop consumption between records.

## Streaming projection and fallback behavior

The Blood kernel resolves requested object members during a single validated traversal for simple plans of up to 32 edges and 4 KiB of pointer bytes. It uses SIMD to scan strings and detect non-ASCII input. Raw token spelling and UTF-8 byte positions are preserved. Escaped strings, requested array elements, deep containers, larger plans and encoded pointer escapes can use the general cursor. Unselected fields must still be valid JSON.

Raw streaming projections reuse a WebAssembly arena and a compiled path plan. The line reader copies split records into a bounded buffer and skips oversized records up to the next newline. The public stream closes the arena on completion, error or early return. Direct callers using compile(paths).openBytes(maxBytes) must close the returned reader in a finally block. Its read method takes a Uint8Array, returns tokens and status arrays, and returns null on invalid input.
