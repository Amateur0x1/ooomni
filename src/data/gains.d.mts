export type Unit = 'day' | 'week' | 'month'
export interface SyncedPlatform {
  /** 每次同步的时间 */
  syncs: string[]
  /** 每条作品历次同步的数字；published 是发布时间，认不出是 0 */
  items: { published: number; points: { at: string; value: number }[] }[]
}
export interface DayGain {
  key: string
  label: string
  name: string
  value: number
  empty?: string
}
export function startOf(ms: number, unit: Unit): Date
export function step(d: Date, unit: Unit, n?: number): Date
export function shortDay(d: Date): string
export function syncedPlatform(data: object, platform: string, metric: string, publishMs: (s: string) => number): SyncedPlatform
export function lastGain(platform: SyncedPlatform): number | null
export function dailyGains(platforms: SyncedPlatform[], limit?: number): DayGain[]
