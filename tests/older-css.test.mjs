import assert from 'node:assert/strict'
import test from 'node:test'
import { olderCss } from '../scripts/older-css.mjs'

const convert = css => olderCss(css).split('\n.poster-image>img')[0].replace(/\n/g, '').replace(/, /g, ',').replace(/([:;{]) +/g, '$1')
test('flex gaps become margins and grid gaps stay', () => {
  assert.equal(convert('.a{display:flex;gap:1rem}'), '.a>*+*{margin-left:1rem}.a>.app-icon:first-child{margin-right:1rem}.a>.app-icon:first-child+*{margin-left:0}.a{display:flex}')
  assert.equal(convert('.a{display:flex;flex-direction:column;gap:1rem 2rem}'), '.a>*+*{margin-top:1rem}.a>.app-icon:first-child{margin-bottom:1rem}.a>.app-icon:first-child+*{margin-top:0}.a{display:flex;flex-direction:column}')
  assert.equal(convert('.a{display:flex;gap:1rem 2rem}.b .a{flex-wrap:wrap}.a{flex-wrap:wrap}'), '.a>*{margin-right:2rem;margin-bottom:1rem}.a{display:flex}.b .a{flex-wrap:wrap}.a{flex-wrap:wrap}')
  assert.equal(convert('.x b{display:flex;gap:1rem}.y b{flex-direction:column}').slice(0, 22), '.x b>*+*{margin-left:1')
  assert.match(convert('.a{display:flex;flex-wrap:wrap;gap:1rem}.b .a{display:flex;gap:2rem}'), /\.b \.a>\*\{margin-right:0;margin-bottom:0\}\.b \.a>\*\+\*\{margin-left:2rem\}/)
  assert.equal(convert('.a{display:grid;gap:1rem}'), '.a{display:grid;gap:1rem}')
  assert.throws(() => convert('.a{gap:1rem}'), /no known display/)
})
test('sizes, focus, shapes and breakpoints suit an old TV browser', () => {
  assert.equal(convert('.a{font-size:clamp(16px,1.25vw,25px);width:min(100%,28rem);bottom:max(22vh,250px)}'), '.a{font-size:1.25vw;width:28rem;bottom:250px}')
  assert.equal(convert('.a{font-size:max(16px,min(1.25vw,25px));grid-template-columns:minmax(0,1fr)}'), '.a{font-size:1.25vw;grid-template-columns:minmax(0,1fr)}')
  assert.equal(convert('.a:focus-visible,.b{inset:0 var(--x) 5%}'), '.a:focus,.b{top:0;right:var(--x);bottom:5%;left:var(--x)}')
  assert.equal(convert('.a,.b{aspect-ratio:2/3}'), '.a,.b{}.a::before,.b::before{content:"";float:left;padding-top:150%}')
  assert.equal(convert('@media(max-width:720px){.a{color:red}}@media(min-width:1101px){.b{color:red}}'), '.b{color:red}')
})
