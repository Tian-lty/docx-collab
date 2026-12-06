// 交给 SuperDoc 之前，把默认样式的 styleId 改成英文标准名。
//
// 中文版 Word、WPS 存的文件里，「正文」样式的 styleId 常是 a（名字仍是 Normal），默认字符、表格、列表样式是 a0、a1、a2。
// SuperDoc 1.47.2 把正文样式写死成 styleId 为 Normal 去找：找不到就读不到正文的字体字号，
// 退回 docDefaults（常是宋体、五号），还把它写死到一部分文字上；导出时再补一个空的默认 Normal 样式。
// Word 打开时按后一个默认样式排版，结果全文字体字号都变了。
//
// styleId 只是文件内部的编号，Word 认的是样式名，所以改编号不改样子。
import { unzipSync, zipSync } from 'fflate';

const CANONICAL = { paragraph: 'Normal', character: 'DefaultParagraphFont', table: 'TableNormal', numbering: 'NoList' };
// 引用 styleId 的元素：样式之间的继承、链接，正文里的段落、字符、表格样式，编号里的样式链接
const REF_TAGS = 'pStyle|rStyle|tblStyle|basedOn|next|link|numStyleLink|styleLink';

const dec = new TextDecoder();
const enc = new TextEncoder();

/** 算出要改的编号：{ 旧 styleId: 标准名 }。标准名已被别的样式占用时，那一类不改。 */
export function defaultStyleRenames(stylesXml) {
  const ids = new Set([...stylesXml.matchAll(/<w:style\b[^>]*\bw:styleId="([^"]*)"/g)].map((m) => m[1]));
  const map = {};
  for (const m of stylesXml.matchAll(/<w:style\b[^>]*>/g)) {
    const tag = m[0];
    if (!/\bw:default="(1|true|on)"/.test(tag)) continue;
    const type = tag.match(/\bw:type="([^"]*)"/)?.[1];
    const id = tag.match(/\bw:styleId="([^"]*)"/)?.[1];
    const want = CANONICAL[type];
    if (!want || !id || id === want || ids.has(want) || map[id]) continue;
    map[id] = want;
  }
  return map;
}

function renameRefs(xml, map) {
  const refRe = new RegExp(`(<w:(?:${REF_TAGS})\\b[^>]*\\bw:val=")([^"]*)(")`, 'g');
  return xml
    .replace(/(<w:style\b[^>]*\bw:styleId=")([^"]*)(")/g, (s, a, id, b) => (id in map ? a + map[id] + b : s))
    .replace(refRe, (s, a, id, b) => (id in map ? a + map[id] + b : s));
}

/**
 * 规范化一份 docx。没有要改的就原样返回同一个 Buffer。
 * @returns {{ buf: Buffer, renamed: Record<string,string> }}
 */
export function normalizeDocx(buf) {
  let files;
  try { files = unzipSync(new Uint8Array(buf)); } catch { return { buf, renamed: {} }; }
  const stylesPath = 'word/styles.xml';
  if (!files[stylesPath]) return { buf, renamed: {} };
  const map = defaultStyleRenames(dec.decode(files[stylesPath]));
  if (!Object.keys(map).length) return { buf, renamed: {} };

  for (const name of Object.keys(files)) {
    if (!/^word\/.*\.xml$/.test(name)) continue;
    const xml = dec.decode(files[name]);
    const out = renameRefs(xml, map);
    if (out !== xml) files[name] = enc.encode(out);
  }
  // [Content_Types].xml 要放第一个，Word 才认
  const ordered = {};
  if (files['[Content_Types].xml']) ordered['[Content_Types].xml'] = files['[Content_Types].xml'];
  for (const [k, v] of Object.entries(files)) if (!(k in ordered)) ordered[k] = v;
  return { buf: Buffer.from(zipSync(ordered, { level: 6 })), renamed: map };
}
