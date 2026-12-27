// Rewrites the built stylesheet for webOS 5 to 23, whose browsers (Chrome 68 to 94) lack parts of it.
// Vite already lowers what has an exact equivalent; here is the rest.
import postcss from 'postcss'

const last = selector => selector.replace(/\[data-v-\w+\]/g, '').trim().split(/[\s>+~]+/).pop()
const autoMargin = /^margin-(?:left|top|right|bottom)$/

export function olderCss(css) {
  const root = postcss.parse(css)
  // A TV app is always 1920 pixels wide.
  root.walkAtRules('media', rule => {
    if (/max-width/.test(rule.params)) rule.remove()
    else if (/min-width|width\s*>=/.test(rule.params)) rule.replaceWith(rule.nodes)
  })
  root.walkRules(rule => {
    rule.selector = rule.selector.replace(/:focus-visible/g, ':focus')
    // Posters and photos keep their shape through a spacer as tall as the shape needs.
    rule.walkDecls('aspect-ratio', decl => {
      const [width, height = 1] = decl.value.split('/').map(Number)
      rule.after(postcss.rule({ selectors: rule.selectors.map(selector => selector + '::before'), nodes: [
        postcss.decl({ prop: 'content', value: '""' }), postcss.decl({ prop: 'float', value: 'left' }), postcss.decl({ prop: 'padding-top', value: +(height / width * 100).toFixed(4) + '%' }),
      ] }))
      decl.remove()
    })
  })
  root.walkDecls(decl => {
    // Of a clamped size, the middle one; of two, the one that applies on a 1920 by 1080 screen.
    decl.value = decl.value.replace(/\bclamp\([^,()]+,([^,()]+),[^()]+\)/g, '$1').replace(/\bmax\([^,()]+,\s*min\(([^,()]+),[^,()]+\)\)/g, '$1').replace(/(^|[\s:(,])(?:min|max)\([^,()]+,([^,()]+)\)/g, '$1$2').replace(/\b(\d*\.?\d+)lh\b/g, (_, n) => +(n * 1.35).toFixed(3) + 'em')
    if (decl.prop === 'inset') {
      const [top, right = top, bottom = top, left = right] = decl.value.split(/\s+(?![^(]*\))/)
      decl.replaceWith(...Object.entries({ top, right, bottom, left }).map(([prop, value]) => postcss.decl({ prop, value })))
      return
    }
    if (autoMargin.test(decl.prop) && decl.value === 'auto') decl.important = true
    if (decl.prop === 'overflow-wrap' && decl.value === 'anywhere') { decl.value = 'break-word'; decl.after({ prop: 'word-break', value: 'break-word' }) }
  })
  // Flex gaps become margins.
  const known = new Map(), byLast = new Map()
  root.walkRules(rule => rule.selectors.forEach(selector => {
    const props = known.get(selector) || {}, loose = byLast.get(last(selector)) || {}
    rule.each(node => { if (node.type === 'decl' && ['display', 'flex-direction', 'flex-wrap'].includes(node.prop)) props[node.prop] = loose[node.prop] = node.value })
    known.set(selector, props); byLast.set(last(selector), loose)
  }))
  const unknown = []
  root.walkRules(rule => {
    const gap = rule.nodes.find(node => node.type === 'decl' && node.prop === 'gap')
    if (!gap) return
    const [row, column = row] = gap.value.split(/\s+(?![^(]*\))/)
    const kinds = rule.selectors.map(selector => {
      const own = known.get(selector), loose = byLast.get(last(selector)), props = own.display ? own : { ...loose, ...own }
      if (/grid/.test(props.display)) return 'grid'
      if (!/flex/.test(props.display)) { unknown.push(selector); return 'grid' }
      const direction = props['flex-direction'] || 'row'
      // Where the same thing wraps elsewhere, the margins from there would add to these.
      const reset = props['flex-wrap'] !== 'wrap' && loose['flex-wrap'] === 'wrap' ? [`${selector}>*{margin-right:0;margin-bottom:0}`] : []
      // An icon may stand before plain text, which no selector can reach, so the icon itself keeps the distance.
      const margins = props['flex-wrap'] === 'wrap' ? [`${selector}>*{margin-right:${column};margin-bottom:${row}}`]
        : direction.startsWith('column') ? [`${selector}>*+*{margin-top:${row}}`, `${selector}>.app-icon:first-child{margin-bottom:${row}}`, `${selector}>.app-icon:first-child+*{margin-top:0}`]
        : [`${selector}>*+*{margin-left:${column}}`, `${selector}>.app-icon:first-child{margin-right:${column}}`, `${selector}>.app-icon:first-child+*{margin-left:0}`]
      rule.before([...reset, ...margins].join(''))
      return 'flex'
    })
    if (kinds.every(kind => kind === 'flex')) gap.remove()
    else if (kinds.includes('flex')) throw new Error('Split this rule into its grid and flex parts: ' + rule.selector)
  })
  if (unknown.length) throw new Error('These rules have a gap but no known display: ' + unknown.join(', '))
  return root.toString() + extra
}

const extra = `
.poster-image>img,.detail-artwork>img,.person-photo>img{position:absolute;top:0;left:0}
label>input{margin-top:.5rem}
`
