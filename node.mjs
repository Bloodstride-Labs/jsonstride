import {readFile} from 'node:fs/promises'
import {createJsonstride} from './web/jsonstride.mjs'
export {createJsonstride}
export async function load(){
  return createJsonstride(await readFile(new URL('./web/jsonstride.wasm',import.meta.url)))
}
