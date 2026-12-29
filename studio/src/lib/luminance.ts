export interface LuminanceStats {
  /** 平均明度 0–100 */
  mean: number
  /** 明暗动态范围（P90 - P10），0–100 */
  contrast: number
  /** 暗部占比（Y < 85），0–100 */
  darkPct: number
  /** 中间调占比（85 <= Y <= 170），0–100 */
  midPct: number
  /** 亮部占比（Y > 170），0–100 */
  brightPct: number
  /** 16 档明度直方图（归一化 0–100） */
  histogram: number[]
  /** 画面基调 */
  tone: '偏暗' | '均衡' | '偏亮'
  /** 对比度评级 */
  contrastLevel: '偏平' | '适中' | '强烈'
  /** 给创作者的一句话诊断 */
  tip: string
  /** 三段明度分区图 dataURL（暗/中/亮，无损 PNG） */
  zonesUrl: string
}

/** 用 Rec.709 亮度公式分析 RGBA 像素，返回明度统计、直方图与可读性建议 */
export function computeLuminanceFromPixels(data: Uint8ClampedArray): Omit<LuminanceStats, 'zonesUrl'> {
  const total = Math.floor(data.length / 4)
  if (total === 0) {
    return {
      mean: 0,
      contrast: 0,
      darkPct: 0,
      midPct: 0,
      brightPct: 0,
      histogram: Array(16).fill(0),
      tone: '均衡',
      contrastLevel: '偏平',
      tip: '暂无像素数据',
    }
  }

  const bins256 = new Uint32Array(256)
  const bins16 = new Uint32Array(16)
  let sum = 0
  let dark = 0
  let mid = 0
  let bright = 0

  for (let i = 0; i < data.length; i += 4) {
    const y = Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
    bins256[y] += 1
    bins16[y >> 4] += 1
    sum += y
    if (y < 85) dark += 1
    else if (y <= 170) mid += 1
    else bright += 1
  }

  const percentile = (p: number) => {
    const target = total * p
    let acc = 0
    for (let v = 0; v < 256; v += 1) {
      acc += bins256[v]
      if (acc >= target) return v
    }
    return 255
  }

  const p10 = percentile(0.1)
  const p90 = percentile(0.9)
  const mean = Math.round((sum / total / 255) * 100)
  const contrast = Math.round(((p90 - p10) / 255) * 100)
  const darkPct = Math.round((dark / total) * 100)
  const brightPct = Math.round((bright / total) * 100)
  const midPct = Math.max(0, 100 - darkPct - brightPct)

  const maxBin = Math.max(1, ...bins16)
  const histogram = Array.from(bins16, (v) => Math.round((v / maxBin) * 100))

  const tone: LuminanceStats['tone'] = mean < 36 ? '偏暗' : mean > 66 ? '偏亮' : '均衡'
  const contrastLevel: LuminanceStats['contrastLevel'] = contrast < 35 ? '偏平' : contrast > 62 ? '强烈' : '适中'

  let tip = '明暗层次清晰，小图信息流下主体较容易识别。'
  if (contrast < 35) {
    tip = '画面明暗偏平，缩成小图时主体和文字容易糊成一片，建议拉高明暗对比。'
  } else if (darkPct >= 70) {
    tip = '暗部占比超过 70%，建议提亮主体或标题文字，避免在深色界面里发闷。'
  } else if (brightPct >= 70) {
    tip = '高光占比超过 70%，浅色背景配深色文字或加暗角会更抓眼。'
  } else if (contrast > 62) {
    tip = '明暗反差很强，小图缩略图下视觉抓手非常明显。'
  }

  return { mean, contrast, darkPct, midPct, brightPct, histogram, tone, contrastLevel, tip }
}

/** 对图片做离线 Canvas 明度分析与高清三段明度分区图 */
export async function analyzeImageLuminance(url: string): Promise<LuminanceStats> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image()
    el.crossOrigin = 'anonymous'
    el.onload = () => resolve(el)
    el.onerror = () => reject(new Error('无法读取封面像素'))
    el.src = url
  })

  const maxSide = 640
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth || 1, img.naturalHeight || 1))
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale))
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale))

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 不可用')
  ctx.drawImage(img, 0, 0, w, h)
  const src = ctx.getImageData(0, 0, w, h)
  const metrics = computeLuminanceFromPixels(src.data)

  // 三段明度分区图（暗部 #1c1c1c / 中间调 #808080 / 高光 #f2f2f2），导出为无损 PNG 保持文字边缘锐利
  const zoneImg = ctx.createImageData(w, h)
  for (let i = 0; i < src.data.length; i += 4) {
    const y = Math.round(0.2126 * src.data[i] + 0.7152 * src.data[i + 1] + 0.0722 * src.data[i + 2])
    const z = y < 85 ? 28 : y <= 170 ? 128 : 242
    zoneImg.data[i] = z
    zoneImg.data[i + 1] = z
    zoneImg.data[i + 2] = z
    zoneImg.data[i + 3] = src.data[i + 3]
  }

  ctx.putImageData(zoneImg, 0, 0)
  const zonesUrl = canvas.toDataURL('image/png')

  return { ...metrics, zonesUrl }
}
