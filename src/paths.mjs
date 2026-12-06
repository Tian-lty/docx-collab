import os from 'node:os';
import path from 'node:path';

/** 守护进程的端口与令牌、CLI 记住的当前文档，都放在这里。DOCX_COLLAB_HOME 可改，测试用。 */
export const stateDir = process.env.DOCX_COLLAB_HOME || path.join(os.homedir(), '.docx-collab');
export const daemonFile = path.join(stateDir, 'daemon.json');
export const cliFile = path.join(stateDir, 'cli.json');
