// 回归：中文版 Word 存的文件，默认样式的 styleId 是 a、a0、a1、a2（名字仍是 Normal 等）。
// SuperDoc 只认 styleId 为 Normal 的正文样式，没规范化时导出会多一个空的默认 Normal 样式、正文被写死成 docDefaults 的宋体。
// 这里用 sample.docx 改出这样一份文件，走一遍 规范化 → SuperDoc 导入 → 导出，查样式和字体。
// 用法：node test/styles.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync, zipSync } from 'fflate';
import { openEditor } from '../src/headless.mjs';
import { normalizeDocx } from '../src/normalize.mjs';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const dec = new TextDecoder();
const enc = new TextEncoder();
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${detail ? '  ' + detail : ''}`); if (!ok) failed++; };

const BODY_FONT = '仿宋_GB2312';

/** 把 sample.docx 改成中文版 Word 的样子：默认样式编号本地化，正文样式仿宋三号，docDefaults 宋体。 */
function localize(buf) {
  const files = unzipSync(new Uint8Array(buf));
  const ids = { Normal: 'a', DefaultParagraphFont: 'a0', TableNormal: 'a1', NoList: 'a2' };
  for (const name of Object.keys(files)) {
    if (!/^word\/.*\.xml$/.test(name)) continue;
    let xml = dec.decode(files[name]);
    for (const [from, to] of Object.entries(ids)) xml = xml.replaceAll(`w:styleId="${from}"`, `w:styleId="${to}"`).replaceAll(`w:val="${from}"/>`, `w:val="${to}"/>`);
    if (name === 'word/styles.xml') {
      // 样式名改回 Normal 等（上面把 <w:name w:val="Normal"/> 也换掉了）
      for (const [from, to] of Object.entries(ids)) xml = xml.replace(new RegExp(`(w:styleId="${to}"[^>]*>\\s*<w:name w:val=")${to}"`), `$1${from === 'DefaultParagraphFont' ? 'Default Paragraph Font' : from === 'TableNormal' ? 'Normal Table' : from === 'NoList' ? 'No List' : from}"`);
      xml = xml.replace(/<w:docDefaults>.*?<\/w:docDefaults>/s, '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:eastAsia="宋体" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults>');
      xml = xml.replace(/(<w:style [^>]*w:styleId="a"[^>]*>.*?)(<w:rPr>.*?<\/w:rPr>)?(<\/w:style>)/s, (s, head, _rpr, tail) =>
        `${head}<w:rPr><w:rFonts w:ascii="${BODY_FONT}" w:eastAsia="${BODY_FONT}" w:hAnsi="${BODY_FONT}" w:cs="${BODY_FONT}"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>${tail}`);
    }
    files[name] = enc.encode(xml);
  }
  return Buffer.from(zipSync(files));
}

const part = (buf, p) => dec.decode(unzipSync(new Uint8Array(buf))[p]).replace(/\s+\/>/g, '/>');
const defaultParaStyles = (buf) => [...part(buf, 'word/styles.xml').matchAll(/<w:style\b[^>]*>/g)]
  .map((m) => m[0]).filter((t) => /w:type="paragraph"/.test(t) && /w:default="1"/.test(t)).map((t) => t.match(/w:styleId="([^"]*)"/)[1]);
const eastAsiaFonts = (buf) => new Set([...part(buf, 'word/document.xml').matchAll(/<w:rFonts\b[^>]*\bw:eastAsia="([^"]*)"/g)].map((m) => m[1]));

const input = localize(fs.readFileSync(path.join(root, 'test', 'fixtures', 'sample.docx')));
check('样本：默认段落样式是 a', defaultParaStyles(input).join() === 'a');

const { buf: normalized, renamed } = normalizeDocx(input);
check('规范化改了四个默认样式', renamed.a === 'Normal' && renamed.a0 === 'DefaultParagraphFont' && renamed.a1 === 'TableNormal' && renamed.a2 === 'NoList', JSON.stringify(renamed));
check('styleId 已是标准名时不动', normalizeDocx(normalized).buf === normalized);

const ed = await openEditor(normalized);
const out = Buffer.from(await ed.exportDocx({}));
ed.destroy?.();

const defs = defaultParaStyles(out);
check('导出后只有一个默认段落样式', defs.length === 1 && defs[0] === 'Normal', defs.join());
const fonts = [...eastAsiaFonts(out)];
check('正文没被写成 docDefaults 的宋体', !fonts.includes('宋体') && !fonts.includes('Times New Roman'), fonts.join('、'));
const normalStyle = part(out, 'word/styles.xml').match(/<w:style\b[^>]*w:styleId="Normal"[^>]*>.*?<\/w:style>/s)?.[0] ?? '';
check('正文样式的字体字号还在', normalStyle.includes(`w:eastAsia="${BODY_FONT}"`) && normalStyle.includes('<w:sz w:val="32"/>'));

console.log(failed ? `\n${failed} 项失败` : '\n全部通过');
process.exit(failed ? 1 : 0);
