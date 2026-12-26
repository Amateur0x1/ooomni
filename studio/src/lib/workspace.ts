/** 后台写在 index.html 里的信息：内容放在哪个文件夹、命令怎么叫、插件在哪 */
const info: { home?: string; command?: string; extension?: string; extensionVersion?: string; setup?: boolean; lost?: string } = JSON.parse(
  document.querySelector<HTMLMetaElement>('meta[name="ooomni"]')?.content || '{}',
)

export const HOME = info.home || '内容文件夹'
export const COMMAND = info.command || 'ooomni'
export const EXTENSION_DIR = info.extension || 'extension'
export const EXTENSION_VERSION = info.extensionVersion || ''
/** 还没有内容文件夹，先选一个 */
export const SETUP = Boolean(info.setup)
/** 以前用过、现在找不到的文件夹 */
export const LOST = info.lost || ''
