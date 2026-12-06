// 在 Node 里跑无头 SuperDoc。SuperDoc 1.47.2 导入时要用到 window、document 等全局对象，先用 happy-dom 补上。
// 不用 jsdom：它运行时要从安装目录读样式表，打成单文件后找不到。
// 只用 1.x 开源版（AGPL）。2.x 依赖专有的 @superdoc/docx-engine，不升。
import { Window } from 'happy-dom';

const window = new Window({ url: 'http://localhost/' });
window.document.write('<!doctype html><html><body></body></html>');
globalThis.window = window;
globalThis.document = window.document;
for (const k of ['navigator', 'Node', 'HTMLElement', 'Element', 'DOMParser', 'XMLSerializer', 'getComputedStyle',
  'MutationObserver', 'KeyboardEvent', 'MouseEvent', 'Event', 'CustomEvent']) {
  if (!(k in globalThis)) {
    try { globalThis[k] = window[k]; } catch { /* 有些属性只读，跳过 */ }
  }
}

export const SE = await import('superdoc/super-editor');
export const { Editor } = SE;

export const AI_USER = { name: 'AI 助手', email: 'ai@docx-collab.local' };

/** 打开一份 docx。传了 ydoc 就以协作方身份接入那个房间。 */
export function openEditor(buf, extra = {}) {
  return Editor.open(buf, {
    document: window.document,
    isCommentsEnabled: true,
    telemetry: { enabled: false },
    user: AI_USER,
    ...extra,
  });
}
