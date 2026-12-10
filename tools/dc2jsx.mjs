// Converts a Claude Design source (handoff/design/screens/<Name>.dc.html) into a starting TSX view
// plus a fixture JSON with the design's sample values (from class Component.renderVals()).
//
//   node tools/dc2jsx.mjs <Name> <outDir> [--force] [--fixture-only]
//
// The view keeps every inline style value exactly as in the design (converted to React style objects).
// Template values `{{x}}` become `v.x`, `{{t.key}}` becomes `t('key')`, links to other designs become
// <Link to={R.Name}>, and images under assets/images become IMG.<name> from the asset manifest.
// The generated file is a starting point: the page then feeds `v` from the API and wires the handlers.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { parseDocument } from 'htmlparser2';
import { collectKeyframes } from './keyframes.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCREENS = resolve(root, 'handoff/design/screens');

const VOID = new Set(['img', 'br', 'input', 'hr', 'meta', 'link', 'source', 'area', 'col', 'embed', 'wbr']);
const ATTR_RENAME = {
  class: 'className',
  for: 'htmlFor',
  tabindex: 'tabIndex',
  readonly: 'readOnly',
  maxlength: 'maxLength',
  minlength: 'minLength',
  inputmode: 'inputMode',
  autocomplete: 'autoComplete',
  autofocus: 'autoFocus',
  enterkeyhint: 'enterKeyHint',
  colspan: 'colSpan',
  rowspan: 'rowSpan',
  'xlink:href': 'xlinkHref',
  'xml:space': 'xmlSpace',
  crossorigin: 'crossOrigin',
  srcset: 'srcSet',
  contenteditable: 'contentEditable',
  spellcheck: 'spellCheck',
  frameborder: 'frameBorder',
  allowfullscreen: 'allowFullScreen',
  novalidate: 'noValidate',
  accesskey: 'accessKey',
};

function camel(s) {
  return s.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
}
function cssProp(p) {
  p = p.trim();
  if (p.startsWith('--')) return JSON.stringify(p);
  if (p.startsWith('-webkit-')) return 'Webkit' + camel(p.slice(8)).replace(/^./, (c) => c.toUpperCase());
  if (p.startsWith('-moz-')) return 'Moz' + camel(p.slice(5)).replace(/^./, (c) => c.toUpperCase());
  if (p.startsWith('-ms-')) return 'ms' + camel(p.slice(4)).replace(/^./, (c) => c.toUpperCase());
  return camel(p);
}

/** Convert a template path to a JS expression. Loop variables stay bare, everything else hangs off `v`. */
function expr(raw, scope) {
  const e = raw.trim();
  if (e === 'true' || e === 'false' || /^-?\d+(\.\d+)?$/.test(e)) return e;
  const head = e.split('.')[0];
  // a loop variable may be called t (StyleGuide): rename it so it does not hide the translate function
  if (scope.has(head)) return head === 't' ? 'tt' + e.slice(1) : e;
  if (e.startsWith('t.')) return `t(${JSON.stringify(e.slice(2))})`;
  return `v.${e}`;
}

/** Split "a {{b}} c" into parts. */
function splitTpl(s) {
  const parts = [];
  let i = 0;
  const re = /\{\{([^}]*)\}\}/g;
  let m;
  while ((m = re.exec(s))) {
    if (m.index > i) parts.push({ text: s.slice(i, m.index) });
    parts.push({ expr: m[1] });
    i = m.index + m[0].length;
  }
  if (i < s.length) parts.push({ text: s.slice(i) });
  return parts;
}

function valueExpr(s, scope) {
  const parts = splitTpl(s);
  if (parts.length === 1 && parts[0].expr != null) return expr(parts[0].expr, scope);
  if (!parts.some((p) => p.expr != null)) return JSON.stringify(s);
  return '`' + parts.map((p) => (p.expr != null ? '${' + expr(p.expr, scope) + '}' : p.text.replace(/[`\\]/g, '\\$&').replace(/\$\{/g, '\\${'))).join('') + '`';
}

function splitDecls(style) {
  const out = [];
  let depth = 0;
  let cur = '';
  let inTpl = false;
  for (let i = 0; i < style.length; i++) {
    const ch = style[i];
    if (style.startsWith('{{', i)) inTpl = true;
    if (style.startsWith('}}', i)) inTpl = false;
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ';' && depth === 0 && !inTpl) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out.map((d) => d.trim()).filter(Boolean);
}

let RENAMES = [];
let PAGE = '';
function renameAnim(p, val) {
  if (!/^(animation|animation-name)$/.test(p.trim()) || !RENAMES.length) return val;
  return val.replace(/[\w-]+/g, (w) => (RENAMES.includes(w) ? `${w}__${PAGE}` : w));
}

function styleObj(style, scope) {
  const decls = splitDecls(style).map((d) => {
    const i = d.indexOf(':');
    const p = d.slice(0, i);
    const val = renameAnim(p, d.slice(i + 1).trim());
    return `${cssProp(p)}: ${valueExpr(val, scope)}`;
  });
  return `{{ ${decls.join(', ')} }}`;
}

const IMG_RE = /^(?:\.\.\/)+assets\/images\/([\w-]+)\.webp$/;

function attrs(el, scope, ctx) {
  const out = [];
  for (const [k0, val] of Object.entries(el.attribs || {})) {
    let k = k0;
    if (k.startsWith('hint-')) continue;
    if (k === 'style') {
      out.push(`style=${styleObj(val, scope)}`);
      continue;
    }
    if ((k === 'src' || k === 'href' || k === 'xlink:href') && IMG_RE.test(val)) {
      const name = val.match(IMG_RE)[1];
      ctx.images.add(name);
      out.push(`${ATTR_RENAME[k] ?? k}={IMG.${name.replace(/-/g, '_')}}`);
      continue;
    }
    if (el.name === 'a' && k === 'href') continue; // handled by link conversion
    if (/^on[A-Z]/.test(k)) {
      out.push(`${k}={${expr(splitTpl(val)[0]?.expr ?? 'undefined', scope)}}`);
      continue;
    }
    k = ATTR_RENAME[k] ?? (k.startsWith('aria-') || k.startsWith('data-') ? k : k.includes('-') || k.includes(':') ? camel(k.replace(':', '-')) : k);
    if (k === 'value' && el.name === 'input') k = 'defaultValue';
    if (k === 'checked' && el.name === 'input') k = 'defaultChecked';
    if (val === '' && ['disabled', 'checked', 'readOnly', 'required', 'hidden', 'autoFocus', 'multiple', 'selected', 'defaultChecked'].includes(k)) {
      out.push(k);
      continue;
    }
    const ve = valueExpr(val, scope);
    out.push(ve.startsWith('"') ? `${k}=${ve}` : `${k}={${ve}}`);
  }
  return out;
}

function escText(s) {
  return s.replace(/[{}<>]/g, (c) => `{${JSON.stringify(c)}}`);
}

function textNode(data, scope) {
  if (!data.trim()) return data.includes('\n') ? '' : data.length ? '{" "}' : '';
  const flat = data.replace(/\s+/g, ' ');
  const lead = /^ /.test(flat) && !/^\s*\n/.test(data) ? '{" "}' : '';
  const trail = / $/.test(flat) && !/\n\s*$/.test(data) ? '{" "}' : '';
  return (
    lead +
    splitTpl(flat.trim())
      .map((p) => (p.expr != null ? `{${expr(p.expr, scope)}}` : escText(p.text)))
      .join('') +
    trail
  );
}

function node(n, scope, ctx, ind) {
  const pad = '  '.repeat(ind);
  if (n.type === 'text') {
    const t = textNode(n.data, scope);
    return t ? pad + t : '';
  }
  if (n.type === 'comment' || n.type === 'directive') return '';
  if (n.type !== 'tag' && n.type !== 'script' && n.type !== 'style') return '';
  if (n.name === 'helmet' || n.name === 'script') return '';
  const kids = (n.children || []).map((c) => node(c, scope, ctx, ind + 1)).filter(Boolean);
  if (n.name === 'sc-for') {
    const list = expr(splitTpl(n.attribs.list)[0].expr, scope);
    const as0 = n.attribs.as || 'it';
    const as = as0 === 't' ? 'tt' : as0;
    const inner = new Set(scope);
    inner.add(as0);
    const body = (n.children || []).map((c) => node(c, inner, ctx, ind + 2)).filter(Boolean);
    return `${pad}{(${list} ?? []).map((${as}: any, ${as}_i: number) => (\n${pad}  <Fragment key={${as}_i}>\n${body.join('\n')}\n${pad}  </Fragment>\n${pad}))}`;
  }
  if (n.name === 'sc-if') {
    const cond = expr(splitTpl(n.attribs.value)[0].expr, scope);
    return `${pad}{${cond} ? (\n${pad}  <>\n${kids.join('\n')}\n${pad}  </>\n${pad}) : null}`;
  }
  if (n.name === 'dc-import') {
    const name = n.attribs.name;
    ctx.imports.add(name);
    const props = [];
    for (const [k, val] of Object.entries(n.attribs)) {
      if (k === 'name' || k.startsWith('hint-')) continue;
      if (k === 'lang') continue;
      const ve = valueExpr(val, scope);
      props.push(`${camel(k)}={${ve}}`);
    }
    return `${pad}<${name} ${props.join(' ')} />`;
  }
  let tag = n.name;
  const a = attrs(n, scope, ctx);
  if (tag === 'a') {
    const href = n.attribs.href ?? '';
    const m = href.match(/^([\w]+)\.dc\.html$/);
    if (m) {
      ctx.links.add(m[1]);
      tag = 'Link';
      a.unshift(`to={R.${m[1]}}`);
    } else if (/\{\{/.test(href)) {
      tag = 'Link';
      a.unshift(`to={${valueExpr(href, scope)}}`);
    } else if (href) a.unshift(`href=${JSON.stringify(href)}`);
  }
  const open = `${pad}<${tag}${a.length ? ' ' + a.join(' ') : ''}`;
  if (VOID.has(n.name) || (!kids.length && n.name !== 'textarea')) return `${open} />`;
  return `${open}>\n${kids.join('\n')}\n${pad}</${tag}>`;
}

function evalVals(src, name) {
  const m = src.match(/<script type="text\/x-dc"[^>]*data-props='([^']*)'[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return { props: {}, vals: {} };
  const propsDef = JSON.parse(m[1].replace(/&apos;/g, "'").replace(/&quot;/g, '"'));
  const defaults = {};
  for (const [k, d] of Object.entries(propsDef)) if (!k.startsWith('$')) defaults[k] = d.default;
  const code = m[2] + '\n;Component';
  const sandbox = {
    DCLogic: class {
      constructor(props) {
        this.props = props;
        this.state = {};
      }
      setState(s) {
        Object.assign(this.state, typeof s === 'function' ? s(this.state) : s);
      }
    },
    Math,
    Date,
    JSON,
    Array,
    Object,
    Number,
    String,
    console,
    Intl,
    setTimeout: () => 0,
    clearTimeout: () => 0,
    setInterval: () => 0,
    clearInterval: () => 0,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => 0,
    window: {},
    document: { addEventListener() {}, removeEventListener() {} },
    navigator: {},
  };
  try {
    const C = vm.runInNewContext(code, sandbox, { timeout: 2000 });
    const inst = new C({ ...defaults });
    if (typeof inst.init === 'function') inst.init();
    if (typeof inst.componentDidMount === 'function') {
      try {
        inst.componentDidMount();
      } catch {
        /* design-only side effects */
      }
    }
    const vals = inst.renderVals();
    const L10N = C.L10N || {};
    return { props: defaults, vals: JSON.parse(JSON.stringify(vals, (k, v) => (typeof v === 'function' ? undefined : v))), l10n: Object.keys(L10N) };
  } catch (e) {
    console.warn(`[${name}] could not evaluate sample values: ${e.message}`);
    return { props: defaults, vals: {} };
  }
}

export function convert(name) {
  PAGE = name;
  RENAMES = collectKeyframes().renames[name] ?? [];
  const file = resolve(SCREENS, `${name}.dc.html`);
  const src = readFileSync(file, 'utf8');
  const body = src.match(/<x-dc>([\s\S]*)<\/x-dc>/)[1];
  const helmet = (body.match(/<helmet>([\s\S]*?)<\/helmet>/) || ['', ''])[1];
  const doc = parseDocument(body.replace(/<helmet>[\s\S]*?<\/helmet>/, ''), {
    lowerCaseAttributeNames: false,
    lowerCaseTags: false,
    recognizeSelfClosing: true,
    decodeEntities: true,
  });
  const ctx = { imports: new Set(), links: new Set(), images: new Set() };
  const jsx = doc.children.map((c) => node(c, new Set(), ctx, 2)).filter(Boolean);
  const keyframes = [...helmet.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]);
  const extraCss = (helmet.match(/<style>([\s\S]*?)<\/style>/) || ['', ''])[1].trim();
  const { vals, props, l10n } = evalVals(src, name);
  return { jsx: jsx.join('\n'), ctx, keyframes, extraCss, vals, props, l10n };
}

function main() {
  const [name, outDir, ...flags] = process.argv.slice(2);
  if (!name || !outDir) {
    console.error('usage: node tools/dc2jsx.mjs <Name> <outDir> [--force] [--fixture-only]');
    process.exit(1);
  }
  const force = flags.includes('--force');
  const r = convert(name);
  const dir = resolve(root, outDir);
  mkdirSync(dir, { recursive: true });
  const fixtureFile = resolve(dir, `${name}.fixture.json`);
  const { t: _t, ...valsNoT } = r.vals || {};
  writeFileSync(fixtureFile, JSON.stringify({ props: r.props, vals: valsNoT }, null, 1) + '\n');
  if (flags.includes('--fixture-only')) return;
  const viewFile = resolve(dir, `${name}View.tsx`);
  if (existsSync(viewFile) && !force) {
    console.log(`skip ${viewFile} (exists, use --force)`);
    return;
  }
  const imports = [...r.ctx.imports].map((c) => `import { ${c} } from '@/components/${c}';`).join('\n');
  const out = `// Generated from handoff/design/screens/${name}.dc.html by tools/dc2jsx.mjs, then edited by hand.
// Styles are the design's inline values; \`v\` holds the page's data (same names as the design's _vals()).
/* eslint-disable @typescript-eslint/no-unused-vars */
import { Fragment } from 'react';
import { Link } from 'react-router';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
${imports}

// keyframes used: ${r.keyframes.join(', ') || '-'}
// design css: ${r.extraCss.replace(/\n/g, ' ').slice(0, 300)}

export function ${name}View({ v, t }: { v: any; t: (...a: any[]) => any }) {
  return (
${r.jsx}
  );
}
`;
  writeFileSync(viewFile, out);
  console.log(`wrote ${viewFile}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
