// Finds text of the interface that would stay Slovak when the app is switched to English: text that does not go through tr()
// (src/core/i18n.ts). It reads the source with the parser that ships with Vite, so comments and class names are never mistaken
// for text.
//
//   node tools/check-i18n.mjs [path ...]      files or folders, default: src
//
// What it reports:
//   jsx-text   words written straight into JSX:            <p>Zapísať</p>            ->  <p>{tr('Zapísať', 'Log')}</p>
//   attr       a text attribute with a plain string:        label="Hmotnosť"          ->  label={tr('Hmotnosť', 'Weight')}
//   jsx-expr   a string in a JSX expression outside tr():   {done ? 'Hotovo' : null}  ->  {done ? tr('Hotovo', 'Done') : null}
//   slovak     any other string with Slovak letters outside tr(): thrown errors, label maps, sentences built in core
// A string without Slovak letters outside JSX (for example a label map with 'Hotovo') cannot be told from an identifier, so it is
// not reported: such maps have to be read by a person. A line that ends with the comment "i18n-ok" is skipped (data values,
// names of languages). Test files are not checked. Exit code 1 when something is found.
import { parseSync } from 'vite'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SLOVAK = /[áäčďéíĺľňóôŕšťúýž]/i
const WORD = /[A-Za-zÀ-ž]{2,}/g
/** Units, symbols and names that read the same in both languages. */
const NEUTRAL = new Set(['kg', 'g', 'ml', 'kcal', 'cm', 'mm', 'min', 'ks', 'px', 'ok', 'rir', 'usda', 'off', 'id', 'url', 'pwa', 'youtube', 'workout', 'app', 'english', 'slovenčina'])
/** Attributes whose value is read by a person (or a screen reader). */
const TEXT_ATTRS = new Set(['aria-label', 'placeholder', 'title', 'alt', 'label', 'text', 'hint', 'question', 'confirm', 'action', 'ariaLabel', 'unit', 'heading', 'note', 'emptyText'])
/** TypeScript wrappers around an expression; every other TS node is a type and holds no text of the interface. */
const TS_WRAPPERS = new Set(['TSAsExpression', 'TSNonNullExpression', 'TSSatisfiesExpression', 'TSInstantiationExpression'])

const files = []
function collect(p) {
  if (statSync(p).isDirectory()) { for (const e of readdirSync(p)) collect(join(p, e)); return }
  if ((p.endsWith('.ts') || p.endsWith('.tsx')) && !p.endsWith('.test.ts') && !p.endsWith('.d.ts')) files.push(p)
}
for (const p of process.argv.slice(2).length ? process.argv.slice(2) : ['src']) collect(p)

const hasWords = (text) => (text.match(WORD) ?? []).some((w) => !NEUTRAL.has(w.toLowerCase()))
const isText = (n) => (n.type === 'Literal' && typeof n.value === 'string') || n.type === 'TemplateLiteral'
const textOf = (n) => (n.type === 'TemplateLiteral' ? n.quasis.map((q) => q.value.cooked ?? '').join(' ') : n.value)
const isTr = (n) => n.type === 'CallExpression' && n.callee.type === 'Identifier' && n.callee.name === 'tr'

/** The strings a JSX expression can turn into: both branches of a condition, the sides of && || ?? +, the items of an array. */
function valueStrings(n, out = []) {
  if (!n) return out
  if (isText(n)) out.push(n)
  else if (n.type === 'ParenthesizedExpression' || TS_WRAPPERS.has(n.type)) valueStrings(n.expression, out)
  else if (n.type === 'ConditionalExpression') { valueStrings(n.consequent, out); valueStrings(n.alternate, out) }
  else if (n.type === 'LogicalExpression' || (n.type === 'BinaryExpression' && n.operator === '+')) { valueStrings(n.left, out); valueStrings(n.right, out) }
  else if (n.type === 'ArrayExpression') n.elements.forEach((e) => valueStrings(e, out))
  return out
}

let found = 0
for (const file of files) {
  const source = readFileSync(file, 'utf8')
  const { program, errors } = parseSync(file, source)
  if (errors.length) { console.log(`${file}: cannot be parsed (${errors[0].message})`); found++; continue }
  const lineStarts = [0]
  for (let i = 0; i < source.length; i++) if (source[i] === '\n') lineStarts.push(i + 1)
  const lineOf = (pos) => { let lo = 0, hi = lineStarts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1 } return lo }
  const lines = source.split('\n')
  const seen = new Set()
  const allowed = new Set() // strings inside tr(): found while walking down, so no parent links are needed
  const report = (node, rule, text) => {
    const line = lineOf(node.start)
    if (/i18n-ok\s*(\*\/\})?\s*$/.test(lines[line]) || seen.has(node.start)) return
    seen.add(node.start)
    found++
    console.log(`${relative(process.cwd(), file).replace(/\\/g, '/')}:${line + 1}:${node.start - lineStarts[line] + 1}  ${rule.padEnd(8)}  ${text.replace(/\s+/g, ' ').trim().slice(0, 90)}`)
  }
  const visit = (n, parent, inTr) => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) { for (const c of n) visit(c, parent, inTr); return }
    if (typeof n.type !== 'string') return
    if (n.type === 'ImportDeclaration' || n.type === 'ExportAllDeclaration') return
    if (n.type.startsWith('TS') && !TS_WRAPPERS.has(n.type)) return
    const within = inTr || isTr(n)
    if (within && isText(n)) allowed.add(n.start)
    if (n.type === 'JSXText') { if (hasWords(n.value)) report(n, 'jsx-text', n.value) }
    else if (n.type === 'JSXAttribute' && n.value) {
      const name = n.name.type === 'JSXNamespacedName' ? `${n.name.namespace.name}:${n.name.name.name}` : n.name.name
      if (TEXT_ATTRS.has(name)) {
        const strings = n.value.type === 'Literal' ? [n.value] : n.value.type === 'JSXExpressionContainer' ? valueStrings(n.value.expression) : []
        for (const s of strings) if (!within && hasWords(textOf(s))) report(s, 'attr', `${name}: ${textOf(s)}`)
      }
    } else if (n.type === 'JSXExpressionContainer' && parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment')) {
      for (const s of valueStrings(n.expression)) if (!within && hasWords(textOf(s))) report(s, 'jsx-expr', textOf(s))
    }
    if (isText(n) && !within && SLOVAK.test(textOf(n))) {
      const key = parent && parent.type === 'Property' && parent.key === n && !parent.computed
      const compared = parent && parent.type === 'BinaryExpression' && (parent.operator === '===' || parent.operator === '!==')
      const plainAttr = parent && parent.type === 'JSXAttribute' && !TEXT_ATTRS.has(parent.name.name) // not a text attribute
      const caseTest = parent && parent.type === 'SwitchCase' && parent.test === n
      if (!key && !compared && !plainAttr && !caseTest) report(n, 'slovak', textOf(n))
    }
    for (const k of Object.keys(n)) if (k !== 'type' && k !== 'start' && k !== 'end') visit(n[k], n, within)
  }
  visit(program, null, false)
}
console.log(found ? `\n${found} text(s) outside tr() in ${files.length} file(s).` : `No Slovak text outside tr() in ${files.length} file(s).`)
process.exit(found ? 1 : 0)
