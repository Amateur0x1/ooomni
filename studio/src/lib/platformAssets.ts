import type { PublishPlatform } from '@/lib/xhsExtensionBridge'

export const ASSET_FOLDER_LABELS: Record<string, string> = {
  xhs: '小红书',
  douyin: '抖音',
  wechat: '公众号',
  bilibili: 'B站',
  instagram: 'Instagram',
  youtube: 'YouTube',
  x: 'X',
  pinterest: 'Pinterest',
}

export const PLATFORMS: PublishPlatform[] = ['xhs', 'douyin', 'wechat', 'bilibili', 'instagram', 'youtube', 'x']

/** 参考还可以来自只看不发的平台 */
export type ReferencePlatform = PublishPlatform | 'pinterest'
export const REFERENCE_PLATFORMS: ReferencePlatform[] = [...PLATFORMS, 'pinterest']

export const assetFolderLabel = (subdir: string) => ASSET_FOLDER_LABELS[subdir] || subdir

interface AssetLike {
  url: string
  subdir: string
}

// 编码写法不同的同一个地址也算同一个
const urlKey = (url: string) => {
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}

export const isSameAsset = (a?: string | null, b?: string | null) => Boolean(a && b && urlKey(a) === urlKey(b))

/**
 * 一个平台该列出的素材：指定了就只有指定的；没指定才列该平台文件夹里的，供挑选。
 * 其余平台的版本不算在内。
 */
export function platformAssets<T extends AssetLike>(
  all: T[],
  platform: PublishPlatform,
  assignedUrls: Array<string | undefined | null>,
): T[] {
  const assigned = all.filter((f) => assignedUrls.some((u) => isSameAsset(u, f.url)))
  return assigned.length > 0 ? assigned : all.filter((f) => f.subdir === platform)
}

export const otherAssets = <T extends AssetLike>(all: T[], platform: PublishPlatform): T[] =>
  // 点开「换成其他文件」时，本平台文件夹里的排在前面
  [...all.filter((f) => f.subdir === platform), ...all.filter((f) => f.subdir !== platform)]

/** 指定了但磁盘上还没有的文件名（没有则为空） */
export function missingAssigned<T extends AssetLike>(all: T[], url?: string | null): string {
  if (!url || all.some((f) => isSameAsset(f.url, url))) return ''
  return urlKey(url).split('/').pop() || url
}
