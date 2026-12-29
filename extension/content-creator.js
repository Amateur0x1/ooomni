(() => {
  const OPFS_DIR_NAME = 'omni-studio-staging'
  const HUD_ID = 'omni-studio-creator-hud'

  let cancelled = false
  let activePort = null
  let lastTaskPayload = null

  function formatBytes(bytes) {
    if (!bytes || bytes < 0) return '0 B'
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
  }

  function guessMime(filename, fallback = 'application/octet-stream') {
    const ext = (filename || '').toLowerCase().split('.').pop()
    const map = {
      mp4: 'video/mp4',
      mov: 'video/quicktime',
      webm: 'video/webm',
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      webp: 'image/webp',
      gif: 'image/gif',
    }
    return map[ext] || fallback
  }

  function sanitizeFilename(name, index) {
    const clean = String(name || `asset_${index}`).replace(/[\\/:*?"<>|]/g, '_')
    return `${String(index).padStart(2, '0')}_${clean}`
  }

  function base64ToUint8(base64) {
    const binary = atob(base64)
    const len = binary.length
    const bytes = new Uint8Array(len)
    for (let i = 0; i < len; i += 1) {
      bytes[i] = binary.charCodeAt(i)
    }
    return bytes
  }

  function reportProgress(taskId, patch) {
    chrome.runtime.sendMessage({ type: 'CREATOR_PROGRESS_REPORT', taskId, patch }).catch(() => {})
  }

  // ---------- Floating HUD (shadow DOM isolated) ----------
  function ensureHud() {
    let host = document.getElementById(HUD_ID)
    if (host) return host
    host = document.createElement('div')
    host.id = HUD_ID
    host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;'
    const shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = `
      <style>
        .card {
          width: 340px;
          background: rgba(18, 18, 22, 0.95);
          color: #f4f4f5;
          border: 1px solid rgba(255,255,255,0.12);
          border-radius: 14px;
          box-shadow: 0 16px 40px rgba(0,0,0,0.45);
          padding: 14px 16px;
          backdrop-filter: blur(12px);
          font-size: 13px;
          line-height: 1.5;
        }
        .head { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
        .title { font-weight:600; font-size:13px; display:flex; align-items:center; gap:6px; }
        .dot { width:8px; height:8px; border-radius:999px; background:#bff037; display:inline-block; }
        .dot.ok { background:#22c55e; }
        .dot.warn { background:#f59e0b; }
        .close { background:none; border:none; color:#a1a1aa; cursor:pointer; font-size:16px; padding:0 4px; }
        .close:hover { color:#fff; }
        .msg { color:#d4d4d8; font-size:12px; margin-bottom:8px; }
        .bar-wrap { height:6px; background:rgba(255,255,255,0.1); border-radius:999px; overflow:hidden; margin-bottom:6px; }
        .bar { height:100%; width:0%; background:#bff037; transition:width 0.15s ease; }
        .meta { font-size:11px; color:#a1a1aa; display:flex; justify-content:space-between; }
        .warn-box { margin-top:8px; padding:8px 10px; border-radius:8px; background:rgba(245,158,11,0.14); border:1px solid rgba(245,158,11,0.35); color:#fde68a; font-size:11px; }
        .safe-note { margin-top:8px; padding:8px 10px; border-radius:8px; background:rgba(34,197,94,0.12); border:1px solid rgba(34,197,94,0.3); color:#bbf7d0; font-size:11px; }
        .actions { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
        button.btn {
          background:rgba(255,255,255,0.1); color:#fff; border:1px solid rgba(255,255,255,0.15);
          border-radius:8px; padding:5px 10px; font-size:11px; cursor:pointer;
        }
        button.btn:hover { background:rgba(255,255,255,0.18); }
        button.btn.primary { background:#bff037; border-color:#bff037; color:#121909; font-weight:600; }
        button.btn.primary:hover { background:#d0f866; }
      </style>
      <div class="card">
        <div class="head">
          <div class="title"><span class="dot" id="dot"></span><span id="hudTitle">Ooomni 发布助手</span></div>
          <button class="close" id="close" title="隐藏浮窗">×</button>
        </div>
        <div class="msg" id="msg">准备就绪</div>
        <div class="bar-wrap" id="barWrap" style="display:none"><div class="bar" id="bar"></div></div>
        <div class="meta" id="meta" style="display:none"><span id="metaL"></span><span id="metaR"></span></div>
        <div class="warn-box" id="warnBox" style="display:none"></div>
        <div class="safe-note" id="safeNote" style="display:none"></div>
        <div class="actions" id="actions"></div>
      </div>
    `
    shadow.getElementById('close').addEventListener('click', () => host.remove())
    document.documentElement.appendChild(host)
    return host
  }

  function updateHud({
    title = 'Ooomni 发布助手',
    status = 'working',
    message = '',
    percent = null,
    metaLeft = '',
    metaRight = '',
    warnings = [],
    safeNote = '',
    actions = [],
  }) {
    const host = ensureHud()
    const s = host.shadowRoot
    s.getElementById('hudTitle').textContent = title
    const dot = s.getElementById('dot')
    dot.className = `dot ${status === 'ok' ? 'ok' : status === 'warn' ? 'warn' : ''}`
    s.getElementById('msg').textContent = message

    const barWrap = s.getElementById('barWrap')
    const meta = s.getElementById('meta')
    if (percent != null) {
      barWrap.style.display = 'block'
      s.getElementById('bar').style.width = `${Math.max(0, Math.min(100, percent))}%`
      meta.style.display = 'flex'
      s.getElementById('metaL').textContent = metaLeft
      s.getElementById('metaR').textContent = metaRight
    } else {
      barWrap.style.display = 'none'
      meta.style.display = 'none'
    }

    const warnBox = s.getElementById('warnBox')
    if (warnings.length > 0) {
      warnBox.style.display = 'block'
      warnBox.textContent = warnings.join('；')
    } else {
      warnBox.style.display = 'none'
    }

    const safeEl = s.getElementById('safeNote')
    if (safeNote) {
      safeEl.style.display = 'block'
      safeEl.textContent = safeNote
    } else {
      safeEl.style.display = 'none'
    }

    const actionsEl = s.getElementById('actions')
    actionsEl.innerHTML = ''
    for (const act of actions) {
      const btn = document.createElement('button')
      btn.className = `btn ${act.primary ? 'primary' : ''}`
      btn.textContent = act.label
      btn.addEventListener('click', act.onClick)
      actionsEl.appendChild(btn)
    }
  }

  // ---------- OPFS Helpers ----------
  async function getStagingDir(clearFirst = false) {
    const root = await navigator.storage.getDirectory()
    if (clearFirst) {
      try {
        await root.removeEntry(OPFS_DIR_NAME, { recursive: true })
      } catch {
        // ignore
      }
    }
    return root.getDirectoryHandle(OPFS_DIR_NAME, { create: true })
  }

  async function clearOpfsStaging() {
    const root = await navigator.storage.getDirectory()
    try {
      await root.removeEntry(OPFS_DIR_NAME, { recursive: true })
    } catch {
      // already clean
    }
    return { ok: true }
  }

  async function streamDirectCorsToOpfs(fileInfo, writable, onProgress) {
    const resp = await fetch(fileInfo.url, { mode: 'cors', cache: 'no-store' })
    if (!resp.ok || !resp.body) {
      throw new Error(`HTTP ${resp.status}`)
    }
    const totalBytes = Number(resp.headers.get('content-length') || fileInfo.size || 0)
    const contentType = resp.headers.get('content-type') || guessMime(fileInfo.name)
    const reader = resp.body.getReader()
    let loadedBytes = 0

    while (true) {
      if (cancelled) {
        await reader.cancel().catch(() => {})
        throw new Error('任务已取消')
      }
      const { done, value } = await reader.read()
      if (done) break
      if (value && value.byteLength > 0) {
        await writable.write(value)
        loadedBytes += value.byteLength
        onProgress(loadedBytes, totalBytes, '直连 OPFS 流式落盘')
      }
    }
    return { loadedBytes, contentType }
  }

  async function streamViaBackgroundPortToOpfs(fileInfo, writable, onProgress) {
    return new Promise((resolve, reject) => {
      const port = chrome.runtime.connect({ name: 'omni-opfs-stream' })
      activePort = port
      const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
      let totalBytes = fileInfo.size || 0
      let contentType = guessMime(fileInfo.name)
      let loadedBytes = 0
      let writeChain = Promise.resolve()

      const cleanup = () => {
        if (activePort === port) activePort = null
        try {
          port.disconnect()
        } catch {
          // ignore
        }
      }

      port.onDisconnect.addListener(() => {
        if (cancelled) reject(new Error('任务已取消'))
      })

      port.onMessage.addListener((msg) => {
        if (msg.requestId !== requestId) return

        if (msg.type === 'STREAM_META') {
          if (msg.totalBytes) totalBytes = msg.totalBytes
          if (msg.contentType) contentType = msg.contentType
          return
        }

        if (msg.type === 'STREAM_CHUNK') {
          writeChain = writeChain
            .then(async () => {
              if (cancelled) throw new Error('任务已取消')
              const bytes = base64ToUint8(msg.base64)
              await writable.write(bytes)
              loadedBytes += bytes.byteLength
              onProgress(loadedBytes, totalBytes || msg.totalBytes || 0, '插件后台无跨域流式通道')
              port.postMessage({ type: 'CHUNK_ACK', requestId })
            })
            .catch((err) => {
              cleanup()
              reject(err)
            })
          return
        }

        if (msg.type === 'STREAM_END') {
          writeChain
            .then(() => {
              cleanup()
              resolve({ loadedBytes, contentType })
            })
            .catch((err) => {
              cleanup()
              reject(err)
            })
          return
        }

        if (msg.type === 'STREAM_ERROR') {
          cleanup()
          reject(new Error(msg.error || '后台流式传输失败'))
        }
      })

      port.postMessage({ type: 'FETCH_FILE_STREAM', requestId, url: fileInfo.url })
    })
  }

  async function stageFileToOpfs(stagingDir, fileInfo, index, totalFiles, task) {
    const safeName = sanitizeFilename(fileInfo.name, index)
    const fileHandle = await stagingDir.getFileHandle(safeName, { create: true })
    const writable = await fileHandle.createWritable()
    const hudTitle = `Ooomni · ${task.platformName}发布助手`

    let lastReportAt = 0
    const onProgress = (loadedBytes, totalBytes, channel) => {
      const now = Date.now()
      const percent = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 100)) : 0
      if (now - lastReportAt < 180 && loadedBytes < totalBytes) return
      lastReportAt = now

      const label = `${fileInfo.name} (${index + 1}/${totalFiles})`
      updateHud({
        title: hudTitle,
        status: 'working',
        message: `正在流式写入 OPFS：${label}`,
        percent,
        metaLeft: `${formatBytes(loadedBytes)} / ${totalBytes ? formatBytes(totalBytes) : '未知'}`,
        metaRight: `${percent}% · ${channel}`,
      })
      reportProgress(task.id, {
        status: 'streaming_opfs',
        message: `正在流式写入 OPFS：${label} (${percent}%)`,
        progress: {
          fileIndex: index,
          fileCount: totalFiles,
          fileName: fileInfo.name,
          loadedBytes,
          totalBytes,
          percent,
          channel,
        },
      })
    }

    let result
    try {
      try {
        result = await streamDirectCorsToOpfs(fileInfo, writable, onProgress)
      } catch (directErr) {
        if (cancelled) throw directErr
        await writable.truncate(0)
        await writable.seek(0)
        result = await streamViaBackgroundPortToOpfs(fileInfo, writable, onProgress)
      }
      await writable.close()
    } catch (err) {
      await writable.abort().catch(() => {})
      throw err
    }

    const diskFile = await fileHandle.getFile()
    const mime = guessMime(fileInfo.name, result.contentType)
    return new File([diskFile], fileInfo.name, {
      type: mime,
      lastModified: Date.now(),
    })
  }

  // ---------- DOM Helpers ----------
  function isLoginRequired(selectors) {
    const href = window.location.href
    if ((selectors.loginUrlPatterns || []).some((p) => href.includes(p))) {
      return true
    }
    for (const sel of selectors.loginFormSelectors || []) {
      const el = document.querySelector(sel)
      if (el && el.offsetParent !== null) return true
    }
    return false
  }

  function queryFirst(selectorList) {
    for (const sel of selectorList || []) {
      const el = document.querySelector(sel)
      if (el) return el
    }
    return null
  }

  async function waitForSelector(selectorList, timeoutMs = 20000) {
    const started = Date.now()
    while (Date.now() - started < timeoutMs) {
      if (cancelled) throw new Error('任务已取消')
      const el = queryFirst(selectorList)
      if (el) return el
      await new Promise((r) => setTimeout(r, 350))
    }
    return null
  }

  async function switchPublishTabIfNeeded(mode, selectors) {
    const targetTexts = mode === 'image' ? selectors.imageTabTexts : selectors.videoTabTexts
    const candidates = []
    for (const sel of selectors.tabItemSelectors || []) {
      candidates.push(...document.querySelectorAll(sel))
    }
    const visible = candidates.filter((el) => el.offsetParent !== null)
    const pool = visible.length > 0 ? visible : candidates
    for (const el of pool) {
      const txt = (el.innerText || el.textContent || '').trim()
      if ((targetTexts || []).some((t) => txt === t || txt.includes(t))) {
        el.click()
        await new Promise((r) => setTimeout(r, 600))
        return true
      }
    }
    return false
  }

  function findClickableByExactText(text, root = document) {
    const els = [...root.querySelectorAll('label, span, div, button, li')].filter((el) => {
      if (el.offsetParent === null) return false
      const t = (el.innerText || el.textContent || '').trim()
      return t === text && el.children.length <= 3
    })
    return els[0] || null
  }

  async function setXhsScheduleTime(dtInput, scheduleTime, warnings) {
    const m = String(scheduleTime || '')
      .trim()
      .match(/^(\d{4})-(\d{1,2})-(\d{1,2})\s+(\d{1,2}):(\d{1,2})/)
    if (!m) {
      warnings.push(`定时发布时间格式无法解析（${scheduleTime}），请手动选择`)
      return
    }
    const targetYear = Number(m[1])
    const targetMonth = Number(m[2])
    const targetDay = String(Number(m[3]))
    const targetHour = String(Number(m[4])).padStart(2, '0')
    const targetMin = String(Number(m[5])).padStart(2, '0')
    const expected = `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')} ${targetHour}:${targetMin}`

    if ((dtInput.value || '').includes(expected)) return

    const dpWrap = dtInput.closest('.d-datepicker')
    if (dpWrap) {
      dpWrap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
      dpWrap.click()
    }
    dtInput.click()
    dtInput.focus()

    let pop = null
    const popStart = Date.now()
    while (Date.now() - popStart < 3500) {
      pop = document.querySelector('.post-time-date-picker-popover-class')
      if (pop && pop.offsetParent !== null) break
      await new Promise((r) => setTimeout(r, 150))
    }
    if (!pop || pop.offsetParent === null) {
      warnings.push(`未弹出定时发布日历面板，请手动设置定时：${scheduleTime}`)
      return
    }

    // Navigate calendar month/year if needed (max 12 steps)
    for (let step = 0; step < 12; step += 1) {
      const headerClickables = [...pop.querySelectorAll('.d-datepicker-header .d-clickable')]
      const ymTexts = headerClickables.map((el) => (el.innerText || '').trim())
      const curYear = Number((ymTexts[2] || '').replace(/[^\d]/g, ''))
      const curMonth = Number((ymTexts[3] || '').replace(/[^\d]/g, ''))
      if (!curYear || !curMonth || (curYear === targetYear && curMonth === targetMonth)) break
      const curTotal = curYear * 12 + curMonth
      const targetTotal = targetYear * 12 + targetMonth
      const navBtn = targetTotal > curTotal ? headerClickables[4] : headerClickables[1]
      if (!navBtn) break
      navBtn.click()
      await new Promise((r) => setTimeout(r, 200))
    }

    const dayCell = [...pop.querySelectorAll('.d-datepicker-cell.d-clickable:not(.disabled)')].find(
      (el) => !String(el.className).includes('placeholder') && (el.innerText || '').trim() === targetDay,
    )
    if (dayCell) {
      // 小红书 d-datepicker 再次点击已 picked 的日期会反选并清空值，导致定时发布开关自动关闭
      if (!dayCell.classList.contains('picked')) {
        dayCell.click()
        await new Promise((r) => setTimeout(r, 250))
      }
    } else {
      warnings.push(`日历中未找到可选日期 ${targetYear}-${targetMonth}-${targetDay}（小红书定时需在允许范围内），请手动核对`)
    }

    const timebars = [...pop.querySelectorAll('.d-timepicker-timebar')]
    const hourEl =
      timebars[0] &&
      [...timebars[0].querySelectorAll('.d-timepicker-time.d-clickable:not(.disabled)')].find(
        (el) => (el.innerText || '').replace(/[时分\s]/g, '') === targetHour,
      )
    if (hourEl && !hourEl.classList.contains('active') && !hourEl.classList.contains('picked')) {
      hourEl.scrollIntoView?.({ block: 'nearest' })
      hourEl.click()
      await new Promise((r) => setTimeout(r, 200))
    }

    const minEl =
      timebars[1] &&
      [...timebars[1].querySelectorAll('.d-timepicker-time.d-clickable:not(.disabled)')].find(
        (el) => (el.innerText || '').replace(/[时分\s]/g, '') === targetMin,
      )
    if (minEl && !minEl.classList.contains('active') && !minEl.classList.contains('picked')) {
      minEl.scrollIntoView?.({ block: 'nearest' })
      minEl.click()
      await new Promise((r) => setTimeout(r, 250))
    }

    document.body.click()
    await new Promise((r) => setTimeout(r, 300))

    const freshInput = document.querySelector('.post-time-wrapper .d-datepicker-input-filter input.d-text') || dtInput
    const actualVal = (freshInput?.value || '').trim()
    if (!actualVal.includes(expected)) {
      warnings.push(`定时发布当前显示「${actualVal}」，与目标「${expected}」不一致，请手动核对`)
    }
  }

  async function applyPlatformMetadata(task, selectors, warnings) {
    const meta = task.meta || {}
    const platform = task.platform || 'xhs'

    // 1. 定时发布 (YYYY-MM-DD HH:mm)
    if (meta.scheduleTime) {
      try {
        if (platform === 'xhs') {
          const sw = queryFirst(selectors.scheduleSwitch)
          if (sw) {
            const isChecked = sw.classList.contains('checked') || sw.checked === true
            if (!isChecked) {
              sw.click()
              await new Promise((r) => setTimeout(r, 500))
            }
          }
          const dtInput = await waitForSelector(selectors.scheduleInput, 4000)
          if (dtInput) {
            await setXhsScheduleTime(dtInput, meta.scheduleTime, warnings)
          } else {
            warnings.push(`未找到定时发布时间框，请手动设置定时：${meta.scheduleTime}`)
          }
        } else if (platform === 'douyin') {
          const radio = findClickableByExactText(selectors.scheduleRadioText || '定时发布')
          if (radio) {
            radio.click()
            await new Promise((r) => setTimeout(r, 600))
          }
          const dtInput = await waitForSelector(selectors.scheduleInput, 4000)
          if (dtInput) {
            dtInput.focus()
            setNativeInputValue(dtInput, meta.scheduleTime)
            dtInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
            dtInput.blur()
          } else {
            warnings.push(`未找到抖音定时发布时间框，请手动设置：${meta.scheduleTime}`)
          }
        }
      } catch {
        warnings.push(`设置定时发布（${meta.scheduleTime}）未完全生效，请核对`)
      }
    }

    // 2. 可见范围（公开 / 好友可见 / 仅自己可见）
    if (meta.visibility && meta.visibility !== 'public') {
      const targetLabel = selectors.visibilityLabels?.[meta.visibility]
      if (targetLabel) {
        try {
          if (platform === 'xhs') {
            const selWrap = queryFirst(selectors.visibilitySelect)
            if (selWrap) {
              selWrap.click()
              await new Promise((r) => setTimeout(r, 400))
              const opt = findClickableByExactText(targetLabel)
              if (opt) opt.click()
              else warnings.push(`未找到可见范围选项「${targetLabel}」，请手动切换`)
            }
          } else if (platform === 'douyin') {
            const opt = findClickableByExactText(targetLabel)
            if (opt) opt.click()
            else warnings.push(`未找到抖音可见范围「${targetLabel}」，请手动切换`)
          }
        } catch {
          warnings.push(`切换可见范围「${targetLabel}」失败，请手动确认`)
        }
      }
    }

    // 3. 小红书专属：原创声明（含二次弹窗勾选协议 + 点击「声明原创」）& 允许正文复制
    if (platform === 'xhs') {
      if (meta.originalClaim === true) {
        const sw = queryFirst(selectors.originalSwitch)
        if (sw) {
          const isChecked = sw.classList.contains('checked') || sw.checked === true
          if (!isChecked) {
            sw.click()
            await new Promise((r) => setTimeout(r, 700))
            // 小红书原创声明二次确认弹窗（Chrome DevTools 实测）
            const agreeBox = await waitForSelector(
              selectors.originalModalCheckbox || ['.d-modal-content .d-checkbox-simulator', '.d-modal-content input[type="checkbox"]'],
              2500,
            )
            if (agreeBox) {
              agreeBox.click()
              await new Promise((r) => setTimeout(r, 300))
              const confirmBtn = [...document.querySelectorAll('.d-modal-content button')].find(
                (b) => (b.innerText || '').trim().includes(selectors.originalModalConfirmText || '声明原创'),
              )
              if (confirmBtn && !confirmBtn.disabled) {
                confirmBtn.click()
                await new Promise((r) => setTimeout(r, 400))
              } else {
                warnings.push('已打开原创声明弹窗，请确认勾选协议并点击「声明原创」')
              }
            }
          }
        } else {
          warnings.push('未定位到「原创声明」开关，请手动勾选')
        }
      }
      if (meta.allowCopy === false) {
        const labelEl = findClickableByExactText(selectors.allowCopyText || '允许正文复制')
        const sw = labelEl?.closest('.custom-switch-wrapper')?.querySelector('.d-switch-simulator, input[type="checkbox"]')
        if (sw) {
          const isChecked = sw.classList.contains('checked') || sw.checked === true
          if (isChecked) sw.click()
        }
      }
      if (meta.aiGenerated === true) {
        try {
          const aiLabel = selectors.aiGeneratedLabel || '笔记含AI合成内容'
          const trigger = queryFirst(
            selectors.declarationSelect || ['.declaration-control .d-select-wrapper', '.declaration-control .d-select'],
          )
          if (trigger) {
            const getSelectedText = () => (trigger.innerText || '').trim()
            const openDeclarationDropdown = async () => {
              trigger.scrollIntoView({ block: 'center', behavior: 'instant' })
              trigger.focus?.()
              trigger.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))
              trigger.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
              trigger.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }))
              trigger.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
              trigger.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
              const start = Date.now()
              while (Date.now() - start < 3000) {
                const dd = [...document.querySelectorAll(selectors.declarationDropdown || '.declaration-drop-down')].find(
                  (el) => getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden',
                )
                if (dd) return dd
                await new Promise((r) => setTimeout(r, 120))
              }
              return null
            }

            if (!getSelectedText().includes(aiLabel)) {
              let applied = false
              for (let attempt = 0; attempt < 2 && !applied; attempt += 1) {
                const dropdown = await openDeclarationDropdown()
                if (!dropdown) continue
                const opt =
                  [...dropdown.querySelectorAll('.d-option-content')].find(
                    (el) => (el.innerText || el.textContent || '').trim() === aiLabel,
                  ) ||
                  [...dropdown.querySelectorAll('.d-option-name')].find(
                    (el) => (el.innerText || el.textContent || '').trim() === aiLabel,
                  )?.closest('.d-option-content') ||
                  null
                if (!opt) continue
                opt.click()
                const waitStart = Date.now()
                while (Date.now() - waitStart < 2500) {
                  if (getSelectedText().includes(aiLabel)) {
                    applied = true
                    break
                  }
                  await new Promise((r) => setTimeout(r, 150))
                }
              }
              if (!applied) {
                const actual = getSelectedText()
                warnings.push(
                  actual
                    ? `内容类型声明当前为「${actual}」，未成功选为「${aiLabel}」，请手动核对`
                    : `未能在内容类型声明下拉框中选中「${aiLabel}」，请手动选择`,
                )
              }
            }
          } else {
            warnings.push(`未定位到「添加内容类型声明」下拉框，请手动勾选「${aiLabel}」`)
          }
        } catch {
          warnings.push('自动勾选「笔记含AI合成内容」失败，请手动选择')
        }
      }
    }

    // 4. 抖音专属：保存权限（允许 / 不允许）
    if (platform === 'douyin' && meta.allowSave === false) {
      const opt = findClickableByExactText(selectors.allowSaveLabels?.disallow || '不允许')
      if (opt) opt.click()
      else warnings.push('未定位到「保存权限：不允许」，请手动切换')
    }

    // 5. 加入合集（小红书 / 抖音，支持不存在时自动创建）
    if (meta.collection && String(meta.collection).trim()) {
      if (platform === 'xhs') {
        await applyXhsCollection(meta, selectors, warnings)
      } else if (platform === 'douyin') {
        await applyDouyinCollection(task, selectors, warnings)
      }
    }
  }

  function normalizeCollectionName(raw) {
    return String(raw || '').trim().replace(/\s+/g, ' ')
  }

  function matchesCollectionName(actual, target) {
    const a = normalizeCollectionName(actual)
    const b = normalizeCollectionName(target)
    if (!a || !b) return false
    return a === b || a.toLowerCase() === b.toLowerCase()
  }

  async function applyXhsCollection(meta, selectors, warnings) {
    const targetName = normalizeCollectionName(meta.collection).slice(0, 20)
    if (!targetName) return
    const desc = String(meta.collectionDesc || '').trim().slice(0, 50)
    const autoCreate = meta.autoCreateCollection !== false

    try {
      const triggerSelectors = selectors.collectionTrigger || ['.collection-plugin-button', '.collection-plugin-choose']
      const getCurrentTrigger = () => queryFirst(triggerSelectors)
      const trigger = await waitForSelector(triggerSelectors, 4000)
      if (!trigger) {
        warnings.push(`未定位到小红书「加入合集」入口，请手动选择合集「${targetName}」`)
        return
      }
      if (matchesCollectionName(trigger.innerText || trigger.textContent, targetName)) return

      trigger.scrollIntoView({ block: 'center', behavior: 'instant' })
      trigger.click()

      let popover = null
      const popStart = Date.now()
      while (Date.now() - popStart < 3500) {
        const el = document.querySelector(selectors.collectionPopover || '.collection-plugin-popover-content')
        if (el && el.offsetParent !== null) {
          popover = el
          break
        }
        await new Promise((r) => setTimeout(r, 150))
      }
      if (!popover) {
        warnings.push(`未弹出小红书合集列表，请手动选择或创建合集「${targetName}」`)
        return
      }

      const items = [...popover.querySelectorAll(selectors.collectionItem || '.collection-plugin-popover-content .item')]
      const matched = items.find((el) => matchesCollectionName(el.innerText || el.textContent, targetName))

      if (matched) {
        matched.click()
        const waitStart = Date.now()
        while (Date.now() - waitStart < 2500) {
          const cur = getCurrentTrigger()
          if (cur && matchesCollectionName(cur.innerText || cur.textContent, targetName)) return
          await new Promise((r) => setTimeout(r, 150))
        }
        const cur = getCurrentTrigger()
        if (!cur || !matchesCollectionName(cur.innerText || cur.textContent, targetName)) {
          warnings.push(`点击小红书合集「${targetName}」后未确认生效，请手动核对`)
        }
        return
      }

      if (!autoCreate) {
        document.body.click()
        warnings.push(`小红书暂无合集「${targetName}」（未开启自动创建），请手动创建并选择`)
        return
      }

      const createBtn =
        document.querySelector(selectors.collectionCreateTrigger || '.collection-plugin-popover-content .popover-footer') ||
        findClickableByExactText('创建合集', popover)
      if (!createBtn) {
        document.body.click()
        warnings.push(`小红书暂无合集「${targetName}」，且未找到「创建合集」按钮，请手动创建`)
        return
      }

      createBtn.click()
      const form = await waitForSelector([selectors.collectionCreateModal || '.create-collection-form'], 3500)
      if (!form) {
        warnings.push(`未打开小红书「创建合集」弹窗，请手动创建合集「${targetName}」`)
        return
      }

      const nameInput = queryFirst(
        selectors.collectionNameInput || ['.create-collection-input input.d-text', '.create-collection-form input[type="text"]'],
      )
      if (!nameInput) {
        warnings.push(`未定位到小红书合集名称输入框，请手动创建合集「${targetName}」`)
        return
      }
      nameInput.focus()
      setNativeInputValue(nameInput, targetName)
      await new Promise((r) => setTimeout(r, 200))

      if (desc) {
        const descInput = queryFirst(
          selectors.collectionDescInput || ['.create-collection-textarea textarea.d-text', '.create-collection-form textarea'],
        )
        if (descInput) {
          descInput.focus()
          setNativeInputValue(descInput, desc)
          await new Promise((r) => setTimeout(r, 150))
        }
      }

      const confirmText = selectors.collectionCreateConfirmText || '创建并加入'
      const confirmBtn =
        queryFirst(selectors.collectionCreateConfirm || ['.d-modal-content button.create-btn']) ||
        [...document.querySelectorAll('.d-modal-content button')].find((b) => (b.innerText || '').trim().includes(confirmText))
      if (!confirmBtn || confirmBtn.disabled) {
        warnings.push(`已填好小红书新建合集「${targetName}」，请手动点击「${confirmText}」`)
        return
      }
      confirmBtn.click()

      const doneStart = Date.now()
      while (Date.now() - doneStart < 5000) {
        const modalStillOpen = document.querySelector(selectors.collectionCreateModal || '.create-collection-form')
        const cur = getCurrentTrigger()
        const curText = cur ? cur.innerText || cur.textContent || '' : ''
        if (!modalStillOpen && matchesCollectionName(curText, targetName)) return
        await new Promise((r) => setTimeout(r, 200))
      }

      const finalCur = getCurrentTrigger()
      if (!finalCur || !matchesCollectionName(finalCur.innerText || finalCur.textContent, targetName)) {
        warnings.push(`已尝试创建并加入小红书合集「${targetName}」，请手动核对是否生效`)
      }
    } catch {
      warnings.push(`自动加入/创建小红书合集「${targetName}」失败，请手动操作`)
    }
  }

  async function trySelectDouyinCollectionOption(targetName, selectors) {
    const wrap = await waitForSelector(selectors.collectionWrap || ['[class*="mix-sel-wrap-"]'], 4000)
    if (!wrap) return { hasTrigger: false, selected: false }
    const selects = [...wrap.querySelectorAll('.semi-select')]
    const targetSelect = selects[selects.length - 1]
    if (!targetSelect) return { hasTrigger: false, selected: false }

    if (matchesCollectionName(targetSelect.innerText || targetSelect.textContent, targetName)) {
      return { hasTrigger: true, selected: true }
    }

    targetSelect.scrollIntoView({ block: 'center', behavior: 'instant' })
    targetSelect.click()

    let options = []
    const waitStart = Date.now()
    while (Date.now() - waitStart < 2800) {
      const dd = document.querySelector(selectors.collectionDropdown || '.mix-dropdown')
      if (dd && dd.offsetParent !== null) {
        options = [...dd.querySelectorAll(selectors.collectionOption || '.mix-dropdown .semi-select-option')]
        if (options.length > 0) break
      }
      await new Promise((r) => setTimeout(r, 150))
    }

    const matched = options.find((el) => {
      const labelEl = el.querySelector('.semi-select-option-text') || el
      return matchesCollectionName(labelEl.innerText || labelEl.textContent, targetName)
    })

    if (matched) {
      matched.click()
      await new Promise((r) => setTimeout(r, 400))
      return { hasTrigger: true, selected: true }
    }

    // Close dropdown cleanly
    targetSelect.click()
    await new Promise((r) => setTimeout(r, 200))
    return { hasTrigger: true, selected: false }
  }

  async function applyDouyinCollection(task, selectors, warnings) {
    const meta = task.meta || {}
    const targetName = normalizeCollectionName(meta.collection).slice(0, 20)
    if (!targetName) return
    const desc = String(meta.collectionDesc || '').trim().slice(0, 200)
    const autoCreate = meta.autoCreateCollection !== false

    try {
      const firstTry = await trySelectDouyinCollectionOption(targetName, selectors)
      if (!firstTry.hasTrigger) {
        warnings.push(`未定位到抖音「添加合集」下拉框，请手动选择合集「${targetName}」`)
        return
      }
      if (firstTry.selected) return

      if (!autoCreate) {
        warnings.push(`抖音暂无合集「${targetName}」（未开启自动创建），请前往合集管理手动创建`)
        return
      }

      const res = await chrome.runtime.sendMessage({
        type: 'CREATE_DOUYIN_COLLECTION',
        payload: {
          name: targetName,
          desc,
          coverFile: task.coverFile || null,
        },
      })

      if (!res?.ok) {
        warnings.push(`自动创建抖音合集「${targetName}」失败（${res?.error || '未知原因'}），请手动创建`)
        return
      }

      await new Promise((r) => setTimeout(r, 600))
      const secondTry = await trySelectDouyinCollectionOption(targetName, selectors)
      if (!secondTry.selected) {
        warnings.push(`已自动创建抖音合集「${targetName}」；当前发布页下拉列表未实时刷新，请手动选择或刷新后选择该合集`)
      }
    } catch {
      warnings.push(`自动加入/创建抖音合集「${targetName}」失败，请手动操作`)
    }
  }

  async function buildFallbackCollectionCoverFile(name) {
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    const grad = ctx.createLinearGradient(0, 0, 1080, 1080)
    grad.addColorStop(0, '#18181b')
    grad.addColorStop(1, '#27272a')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1080, 1080)

    ctx.fillStyle = '#fe2c55'
    ctx.fillRect(100, 390, 120, 14)

    ctx.fillStyle = '#fafafa'
    ctx.font = 'bold 76px -apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", sans-serif'
    const text = String(name || '作品合集').slice(0, 20)
    const lines = []
    for (let i = 0; i < text.length; i += 8) lines.push(text.slice(i, i + 8))
    lines.forEach((line, idx) => {
      ctx.fillText(line, 100, 500 + idx * 105)
    })

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    return new File([blob], 'collection-cover.jpg', { type: 'image/jpeg', lastModified: Date.now() })
  }

  async function resolveDouyinCollectionCoverFile(coverFileInfo, name) {
    if (coverFileInfo?.url) {
      try {
        const resp = await fetch(coverFileInfo.url, { mode: 'cors', cache: 'no-store' })
        if (resp.ok) {
          const blob = await resp.blob()
          const mime = blob.type && blob.type.startsWith('image/') ? blob.type : guessMime(coverFileInfo.name, 'image/jpeg')
          return new File([blob], coverFileInfo.name || 'collection-cover.jpg', { type: mime, lastModified: Date.now() })
        }
      } catch {
        // fallback to generated cover
      }
    }
    return buildFallbackCollectionCoverFile(name)
  }

  async function createDouyinCollectionOnPage(payload, selectors) {
    const name = normalizeCollectionName(payload?.name).slice(0, 20)
    const desc = String(payload?.desc || '').trim().slice(0, 200)
    if (!name) return { ok: false, error: '合集名称不能为空' }

    if (isLoginRequired(selectors)) {
      return { ok: false, code: 'login_required', error: '抖音创作者中心未登录' }
    }
    if (isCaptchaRequired(selectors)) {
      return { ok: false, code: 'captcha_required', error: '抖音创作者中心需要验证' }
    }

    const titleInput = await waitForSelector(
      selectors.collectionCreateTitleInput || ['input[placeholder="请输入合集的标题"]', 'input[placeholder*="合集的标题"]'],
      12000,
    )
    if (!titleInput) {
      return { ok: false, error: '未定位到抖音合集标题输入框' }
    }
    titleInput.focus()
    setNativeInputValue(titleInput, name)
    await new Promise((r) => setTimeout(r, 200))

    if (desc) {
      const descInput = queryFirst(
        selectors.collectionCreateDescInput || ['textarea[placeholder="请输入合集的简介"]', 'textarea[placeholder*="合集的简介"]'],
      )
      if (descInput) {
        descInput.focus()
        setNativeInputValue(descInput, desc)
        await new Promise((r) => setTimeout(r, 150))
      }
    }

    // Douyin requires a cover image (设置封面*)
    const coverInput = await waitForSelector(
      selectors.collectionCreateCoverInput || ['input[type="file"][class*="upload-btn-input-"]', 'input[type="file"][accept*="image"]'],
      6000,
    )
    if (!coverInput) {
      return { ok: false, error: '未定位到抖音合集封面上传入口' }
    }
    const coverFile = await resolveDouyinCollectionCoverFile(payload?.coverFile, name)
    const dt = new DataTransfer()
    dt.items.add(coverFile)
    coverInput.files = dt.files
    coverInput.dispatchEvent(new Event('change', { bubbles: true }))

    // Wait for crop modal and click 保存
    const modalSel = selectors.collectionCreateCropModal || '.semi-modal'
    const saveText = selectors.collectionCreateCropSaveText || '保存'
    let cropModal = null
    const modalStart = Date.now()
    while (Date.now() - modalStart < 5000) {
      const m = [...document.querySelectorAll(modalSel)].find((el) => el.offsetParent !== null)
      if (m) {
        cropModal = m
        break
      }
      await new Promise((r) => setTimeout(r, 150))
    }
    if (cropModal) {
      const saveBtn = [...cropModal.querySelectorAll('button')].find((b) => (b.innerText || '').trim() === saveText)
      if (saveBtn) {
        saveBtn.click()
        const closeStart = Date.now()
        while (Date.now() - closeStart < 8000) {
          const stillOpen = [...document.querySelectorAll(modalSel)].some((el) => el.offsetParent !== null)
          if (!stillOpen) break
          await new Promise((r) => setTimeout(r, 150))
        }
      }
    }

    await new Promise((r) => setTimeout(r, 500))
    const submitText = selectors.collectionCreateSubmitText || '创建'
    const submitBtn =
      queryFirst(selectors.collectionCreateSubmit || ['button[class*="btn-create-"]']) ||
      [...document.querySelectorAll('button')].find((b) => b.offsetParent !== null && (b.innerText || '').trim() === submitText)
    if (!submitBtn || submitBtn.disabled) {
      return { ok: false, error: '抖音「创建」按钮不可用，请检查合集名称或封面' }
    }
    submitBtn.click()

    const createStart = Date.now()
    while (Date.now() - createStart < 7000) {
      if (!window.location.href.includes('/collection/create')) {
        return { ok: true, name }
      }
      await new Promise((r) => setTimeout(r, 250))
    }

    const toastText = [...document.querySelectorAll('.semi-toast-content-text, [role="alert"]')]
      .map((el) => (el.innerText || '').trim())
      .filter(Boolean)
      .join('；')
    if (toastText && /失败|重复|已存在|不能|错误/.test(toastText)) {
      return { ok: false, error: toastText }
    }
    return { ok: true, name }
  }

  function setNativeInputValue(input, value) {
    const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
    if (setter) setter.call(input, value)
    else input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }

  function pastePlainText(editor, text) {
    const dt = new DataTransfer()
    dt.setData('text/plain', text)
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }

  function pasteRichHtml(editor, html, plainText) {
    const dt = new DataTransfer()
    dt.setData('text/html', html)
    dt.setData('text/plain', plainText || '')
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
  }

  async function fillWechatHtmlBody(editor, html, plainText) {
    if (!html) return fillBodyEditor(editor, plainText, 'wechat')
    editor.focus()
    const selection = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(editor)
    selection.removeAllRanges()
    selection.addRange(range)

    pasteRichHtml(editor, html, plainText)
    await new Promise((r) => setTimeout(r, 450))
    if ((editor.innerText || '').trim().length > 0) {
      editor.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }

    const inserted = document.execCommand && document.execCommand('insertHTML', false, html)
    if (inserted && (editor.innerText || '').trim().length > 0) {
      editor.dispatchEvent(new Event('change', { bubbles: true }))
      return true
    }

    return fillBodyEditor(editor, plainText, 'wechat')
  }

  function moveCaretToEnd(editor) {
    editor.focus()
    const sel = window.getSelection()
    if (!sel) return
    sel.selectAllChildren(editor)
    sel.collapseToEnd()
  }

  async function fillBodyEditor(editor, bodyText, platform) {
    if (!bodyText) return true
    if (editor.tagName === 'TEXTAREA' || editor.tagName === 'INPUT') {
      setNativeInputValue(editor, bodyText)
      return true
    }

    editor.focus()
    const selection = window.getSelection()
    const range = document.createRange()
    range.selectNodeContents(editor)
    selection.removeAllRanges()
    selection.addRange(range)

    // 抖音 Ace/Slate 编辑器：ClipboardEvent('paste') 原生完美保留空行与段落（DevTools 实测）
    if (platform === 'douyin') {
      pastePlainText(editor, bodyText)
      await new Promise((r) => setTimeout(r, 350))
      if ((editor.innerText || '').trim().length > 0) {
        editor.dispatchEvent(new Event('change', { bubbles: true }))
        return true
      }
    }

    const inserted = document.execCommand && document.execCommand('insertText', false, bodyText)
    if (!inserted || !(editor.textContent || '').trim()) {
      editor.innerHTML = ''
      const lines = bodyText.split('\n')
      for (const line of lines) {
        const p = document.createElement('p')
        if (line) p.textContent = line
        else p.appendChild(document.createElement('br'))
        editor.appendChild(p)
      }
      editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: bodyText }))
    }
    editor.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  }

  async function insertOfficialHashtags(editor, hashtags, platform, selectors) {
    const tags = (hashtags || []).map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean)
    if (tags.length === 0) return

    moveCaretToEnd(editor)
    // Add blank line before hashtag row
    if (platform === 'douyin') {
      pastePlainText(editor, '\n\n')
    } else {
      document.execCommand('insertText', false, '\n\n')
    }
    await new Promise((r) => setTimeout(r, 250))

    const topicSelectors = selectors.topicItemSelectors || []

    for (const tag of tags) {
      if (cancelled) return
      moveCaretToEnd(editor)
      document.execCommand('insertText', false, `#${tag}`)

      // Wait for official topic autocomplete dropdown
      const started = Date.now()
      let matchedEl = null
      while (Date.now() - started < 2200) {
        if (cancelled) return
        for (const sel of topicSelectors) {
          const candidates = [...document.querySelectorAll(sel)].filter((el) => el.offsetParent !== null)
          if (candidates.length > 0) {
            // Prefer exact match, otherwise first suggestion
            const exact = candidates.find((el) => {
              const firstLine = (el.innerText || '').trim().split('\n')[0].trim().replace(/^#/, '')
              return firstLine.toLowerCase() === tag.toLowerCase()
            })
            matchedEl = exact || candidates[0]
            break
          }
        }
        if (matchedEl) break
        await new Promise((r) => setTimeout(r, 150))
      }

      if (matchedEl) {
        matchedEl.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
        matchedEl.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }))
        matchedEl.click()
        await new Promise((r) => setTimeout(r, 380))
      } else {
        // Fallback: keep as text tag separated by space
        document.execCommand('insertText', false, ' ')
        await new Promise((r) => setTimeout(r, 180))
      }
    }
  }

  /**
   * B站封面弹窗有两个比例：首页推荐 4:3、个人空间 16:9。上传只作用于当前选中的比例，除非勾了「双比例同步改动」。
   * 有 4:3 封面：取消同步，两个比例各传各的图。没有：勾上同步，一张图管两个比例。
   * 返回 false 表示没能确认换好，调用方不要点「完成」，把弹窗留给用户。
   */
  async function applyBilibiliDualCover(modal, cover169, cover43, sel, warnings) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (fn, ms) => {
      const start = Date.now()
      while (Date.now() - start < ms) {
        if (cancelled) return null
        const v = fn()
        if (v) return v
        await wait(150)
      }
      return null
    }
    const shownImage = () => {
      const area = modal.querySelector(sel.preview)
      return area ? area.style.backgroundImage : ''
    }
    const upload = async (file) => {
      const input = modal.querySelector(sel.input)
      if (!input) return false
      const before = shownImage()
      const dt = new DataTransfer()
      dt.items.add(file)
      input.files = dt.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      // 每次上传都是新的 blob 地址，地址变了才算换上
      const ok = await until(() => shownImage() && shownImage() !== before, 8000)
      await wait(900) // 画布重绘
      return Boolean(ok)
    }
    const frameOf = (ratio) => {
      const title = [...modal.querySelectorAll(sel.frameTitle)].find((el) => (el.textContent || '').includes(ratio))
      return title ? { title, frame: title.closest('.active, .inactive') } : null
    }
    const activate = async (ratio) => {
      const f = frameOf(ratio)
      if (!f) return false
      if (!f.frame?.classList.contains('active')) f.title.click()
      const ok = await until(() => frameOf(ratio)?.frame?.classList.contains('active'), 3000)
      await wait(300)
      return Boolean(ok)
    }
    const setSync = async (on) => {
      const isOn = () => Boolean(modal.querySelector(sel.syncChecked))
      if (isOn() === on) return true
      const label = modal.querySelector(sel.syncLabel)
      if (!label) return false
      label.click()
      return Boolean(await until(() => isOn() === on, 3000))
    }

    await until(() => modal.querySelector(sel.input), 4000)
    if (!cover43) {
      // 还没有任何封面时不能勾同步，但那时上传本来就会同时填两个比例
      const synced = await setSync(true)
      if (!(await upload(cover169))) {
        warnings.push('B站封面未确认换上，弹窗已保留，请手动选图')
        return false
      }
      if (!synced && !(await setSync(true))) {
        warnings.push('B站「双比例同步改动」没有勾上，弹窗已保留，请核对两个比例的封面')
        return false
      }
      return true
    }

    // 弹窗还没有任何封面时同步取消不掉，先传一张再取消
    let unsynced = await setSync(false)
    await activate('4:3')
    if (!(await upload(cover43))) {
      warnings.push('B站 4:3 封面未确认换上，弹窗已保留，请手动选图')
      return false
    }
    if (!unsynced) unsynced = await setSync(false)
    if (!unsynced) {
      warnings.push('B站「双比例同步改动」没能取消，弹窗已保留，请分别上传 4:3 和 16:9 封面')
      return false
    }
    if (!(await activate('16:9')) || !(await upload(cover169))) {
      warnings.push('B站 16:9 封面未确认换上，弹窗已保留，请点「个人空间封面」后手动选图')
      return false
    }
    return true
  }

  /**
   * 抖音封面弹窗有「设置竖封面 (3:4)」和「设置横封面 (4:3)」两个步骤；
   * 左侧「AI封面 -> 生成参考图」也有一个隐藏 file input，必须限定在 selectArea- 内上传。
   * 返回 false 表示没能确认换好，调用方不要点「完成」，把弹窗留给用户。
   */
  async function applyDouyinDualCover(modal, verticalCover, horizontalCover, sel, warnings) {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (fn, ms) => {
      const start = Date.now()
      while (Date.now() - start < ms) {
        if (cancelled) return null
        const v = fn()
        if (v) return v
        await wait(150)
      }
      return null
    }
    const findStep = (label) =>
      [...modal.querySelectorAll(sel.stepSelector)].find((el) => (el.innerText || '').trim() === label)
    const isStepActive = (el) => Boolean(el && String(el.className || '').includes(sel.activeClassPart))
    const activateStep = async (label) => {
      const step = findStep(label)
      if (!step) return false
      if (!isStepActive(step)) {
        step.click()
        const ok = await until(() => isStepActive(findStep(label)), 3000)
        if (!ok) return false
        await wait(500)
      }
      return true
    }
    const uploadInStep = async (file) => {
      const input = await until(() => modal.querySelector(sel.inputSelector), 4000)
      if (!input) return false
      const dt = new DataTransfer()
      dt.items.add(file)
      input.files = dt.files
      input.dispatchEvent(new Event('input', { bubbles: true }))
      input.dispatchEvent(new Event('change', { bubbles: true }))
      await wait(1800)
      return true
    }

    if (findStep(sel.verticalText)) {
      await activateStep(sel.verticalText)
    }
    if (!(await uploadInStep(verticalCover))) {
      warnings.push('已打开抖音封面弹窗，但未定位到竖版封面上传框，弹窗已保留，请手动选图')
      return false
    }

    if (horizontalCover) {
      if (!(await activateStep(sel.horizontalText))) {
        warnings.push('抖音竖版封面已上传，但未切换到「设置横封面」，弹窗已保留，请手动上传横版封面')
        return false
      }
      if (!(await uploadInStep(horizontalCover))) {
        warnings.push('抖音竖版封面已上传，但未定位到横版封面上传框，弹窗已保留，请手动选图')
        return false
      }
    }

    return true
  }

  async function applyVideoCoverIfProvided(stagingDir, task, selectors, warnings) {
    if (!task.coverFile || task.mode !== 'video') return
    try {
      const stagedCover = await stageFileToOpfs(stagingDir, task.coverFile, 99, 1, task)
      const dual = selectors.coverDualRatio
      const dualSteps = selectors.coverDualSteps
      const stagedCover43 =
        (dual || dualSteps) && task.coverFileLandscape
          ? await stageFileToOpfs(stagingDir, { ...task.coverFileLandscape, name: `4x3-${task.coverFileLandscape.name}` }, 98, 1, task)
          : null
      const triggerSelectors = Array.isArray(selectors.coverTriggerSelectors) ? selectors.coverTriggerSelectors : []
      const triggerTexts = selectors.coverTriggerTexts || ['编辑封面', '修改封面', '更换封面', '选择封面']
      let trigger = null
      const started = Date.now()
      while (Date.now() - started < 20000) {
        if (cancelled) return
        for (const sel of triggerSelectors) {
          const el = document.querySelector(sel)
          if (el) {
            trigger = el
            break
          }
        }
        if (!trigger) {
          for (const txt of triggerTexts) {
            trigger = findClickableByExactText(txt)
            if (trigger) break
          }
        }
        if (trigger) break
        await new Promise((r) => setTimeout(r, 500))
      }
      if (!trigger) {
        warnings.push('视频转码中尚未出现「编辑封面」按钮，请稍后手动上传封面')
        return
      }

      // Hover parent cover card if present (e.g. XHS hides .operator until hover), then click trigger
      const hoverHost = trigger.closest('.default--ai-cover-layout, .cover-plugin-preview, .cover')
      if (hoverHost) {
        hoverHost.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }))
        hoverHost.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
        await new Promise((r) => setTimeout(r, 200))
      }
      trigger.click()

      // Wait for visible cover modal (never fall back to document-level video input)
      const modalSelectors = selectors.coverModalSelectors || [
        '.main-cover-editor-modal',
        '.cover-modal',
        '.d-modal',
        '.semi-modal',
        '[role="dialog"]',
        '[class*="cover-modal"]',
      ]
      let modal = null
      const modalStart = Date.now()
      while (Date.now() - modalStart < 6000) {
        if (cancelled) return
        for (const msel of modalSelectors) {
          const found = [...document.querySelectorAll(msel)].find((el) => {
            const st = getComputedStyle(el)
            return st.display !== 'none' && st.visibility !== 'hidden'
          })
          if (found) {
            modal = found
            break
          }
        }
        if (modal) break
        await new Promise((r) => setTimeout(r, 250))
      }
      if (!modal) {
        warnings.push('点击「编辑封面」后未检测到封面弹窗，请手动上传封面')
        return
      }

      const isDualModal =
        dual &&
        (await (async () => {
          const start = Date.now()
          while (Date.now() - start < 3000) {
            if (modal.querySelector(dual.frameTitle)) return true
            await new Promise((r) => setTimeout(r, 200))
          }
          return false
        })())
      if (isDualModal && !(await applyBilibiliDualCover(modal, stagedCover, stagedCover43, dual, warnings))) return

      const isDouyinDualModal =
        !isDualModal &&
        dualSteps &&
        (await (async () => {
          const start = Date.now()
          while (Date.now() - start < 3000) {
            if (modal.querySelector(dualSteps.inputSelector)) return true
            await new Promise((r) => setTimeout(r, 200))
          }
          return false
        })())
      if (isDouyinDualModal && !(await applyDouyinDualCover(modal, stagedCover, stagedCover43, dualSteps, warnings))) return

      const findCoverInputInModal = () => {
        if (Array.isArray(selectors.coverFileInput)) {
          for (const sel of selectors.coverFileInput) {
            const el = modal.querySelector(sel) || document.querySelector(sel)
            if (el) return el
          }
        }
        return (
          modal.querySelector('input[type="file"][accept*="image"]') ||
          modal.querySelector('input[type="file"]')
        )
      }

      const isXhsCoverModal = Boolean(
        task.platform === 'xhs' || modal.classList.contains('main-cover-editor-modal') || modal.querySelector('.upload-slot'),
      )

      const ensureXhsUploadedCoverActive = async () => {
        const thumb = modal.querySelector('.uploaded-thumbnail')
        if (!thumb) return false
        if (thumb.querySelector('.uploaded-thumbnail-inactive-mask')) {
          thumb.click()
          const activeStart = Date.now()
          while (Date.now() - activeStart < 3000) {
            if (!modal.querySelector('.uploaded-thumbnail-inactive-mask')) break
            await new Promise((r) => setTimeout(r, 150))
          }
        }
        return !modal.querySelector('.uploaded-thumbnail-inactive-mask')
      }

      if (!isDualModal && !isDouyinDualModal) {
        // If XHS modal already has a previous uploaded thumbnail, clear it first so .upload-btn input[type="file"] appears
        let coverInput = findCoverInputInModal()
        if (!coverInput && isXhsCoverModal) {
          const clearBtn = modal.querySelector('.uploaded-thumbnail-clear')
          if (clearBtn) {
            clearBtn.click()
            const clearStart = Date.now()
            while (Date.now() - clearStart < 3000) {
              coverInput = findCoverInputInModal()
              if (coverInput) break
              await new Promise((r) => setTimeout(r, 150))
            }
          }
        }
        // If modal doesn't already expose an image file input, switch to 「上传封面 / 本地上传」 tab (e.g. Douyin)
        if (!coverInput) {
          for (const tabTxt of selectors.coverUploadTabTexts || ['上传封面', '本地上传']) {
            const tab = findClickableByExactText(tabTxt, modal)
            if (tab) {
              tab.click()
              await new Promise((r) => setTimeout(r, 600))
              break
            }
          }
          const inputStart = Date.now()
          while (Date.now() - inputStart < 4000) {
            coverInput = findCoverInputInModal()
            if (coverInput) break
            await new Promise((r) => setTimeout(r, 250))
          }
        }

        if (!coverInput) {
          warnings.push('已打开封面弹窗，但未定位到封面文件上传框，请手动选图')
          return
        }

        const dt = new DataTransfer()
        dt.items.add(stagedCover)
        coverInput.files = dt.files
        coverInput.dispatchEvent(new Event('input', { bubbles: true }))
        coverInput.dispatchEvent(new Event('change', { bubbles: true }))

        if (isXhsCoverModal) {
          // 小红书上传封面需等 .uploaded-thumbnail 渲染完成，并确认未被视频抽帧抢走选中态（无 .uploaded-thumbnail-inactive-mask）
          const uploadStart = Date.now()
          let thumbReady = false
          while (Date.now() - uploadStart < 15000) {
            if (cancelled) return
            const img = modal.querySelector('.uploaded-thumbnail img.uploaded-thumbnail-img')
            if (img && img.getAttribute('src')) {
              thumbReady = true
              break
            }
            await new Promise((r) => setTimeout(r, 250))
          }
          if (!thumbReady) {
            warnings.push('封面上传超时，请在封面弹窗中手动确认封面')
            return
          }
          await ensureXhsUploadedCoverActive()
          // 稍等片刻再二次核对，防止视频首帧加载完成时把焦点切回视频帧
          await new Promise((r) => setTimeout(r, 600))
          await ensureXhsUploadedCoverActive()
        } else {
          // Wait for image upload & crop preview to settle
          await new Promise((r) => setTimeout(r, 1800))
        }
      }

      // Click enabled confirm button inside modal
      const confirmTexts = selectors.coverConfirmTexts || ['完成', '确定', '确认']
      let confirmed = false
      const confirmStart = Date.now()
      while (Date.now() - confirmStart < 8000) {
        if (cancelled) return
        if (isXhsCoverModal && modal.querySelector('.uploaded-thumbnail-inactive-mask')) {
          await ensureXhsUploadedCoverActive()
        }
        for (const okTxt of confirmTexts) {
          const btn = [...modal.querySelectorAll('button, [role="button"], .d-button, .button.submit, .button')].find(
            (b) =>
              b.offsetParent !== null &&
              !b.disabled &&
              !b.classList.contains('disabled') &&
              (b.innerText || '').trim() === okTxt,
          )
          if (btn) {
            btn.click()
            confirmed = true
            const closeStart = Date.now()
            while (Date.now() - closeStart < 8000) {
              if (!document.contains(modal) || getComputedStyle(modal).display === 'none') break
              await new Promise((r) => setTimeout(r, 250))
            }
            break
          }
        }
        if (confirmed) break
        await new Promise((r) => setTimeout(r, 400))
      }
      if (!confirmed) {
        warnings.push('封面已注入弹窗，但未自动点击「完成」，请在封面弹窗中手动确认')
      }
    } catch {
      warnings.push('封面自动上传未完成，请在页面手动核对封面')
    }
  }

  function buildCopyActions(title, body) {
    const actions = []
    if (title) {
      actions.push({
        label: '复制标题',
        onClick: () => navigator.clipboard.writeText(title).catch(() => {}),
      })
    }
    if (body) {
      actions.push({
        label: '复制正文',
        onClick: () => navigator.clipboard.writeText(body).catch(() => {}),
      })
    }
    return actions
  }

  // ---------- Platform-Specific Publish Helpers (IG / YouTube / X) ----------
  function composeCaptionText(title, body, hashtags) {
    const parts = []
    const t = String(title || '').trim()
    const b = String(body || '').trim()
    if (t && (!b || !b.startsWith(t))) parts.push(t)
    if (b) parts.push(b)
    const tags = (hashtags || []).map((x) => String(x || '').trim().replace(/^#+/, '')).filter(Boolean)
    if (tags.length > 0) parts.push(tags.map((x) => `#${x}`).join(' '))
    return parts.join('\n\n')
  }

  async function openInstagramCreateModal(selectors) {
    if (queryFirst(selectors.videoFileInput)) return true
    const createSvg = queryFirst(selectors.createTriggerSelectors || [])
    const trigger = createSvg?.closest('a, [role="button"], div[tabindex]') || createSvg?.parentElement
    if (!trigger) return false
    trigger.click()
    await new Promise((r) => setTimeout(r, 800))

    if (queryFirst(selectors.videoFileInput)) return true
    for (const txt of selectors.createSubmenuTexts || ['帖子', 'Post']) {
      const sub = [...document.querySelectorAll('span, div[role="button"], a')].find((el) => {
        const t = (el.textContent || '').trim()
        return t === txt && el.offsetParent !== null && !el.closest('nav')
      })
      if (sub) {
        sub.click()
        await new Promise((r) => setTimeout(r, 800))
        break
      }
    }
    return Boolean(await waitForSelector(selectors.videoFileInput, 8000))
  }

  // 视频文件自己的宽高（读不出来返回 null）
  function readVideoSize(file) {
    return new Promise((resolve) => {
      const v = document.createElement('video')
      const url = URL.createObjectURL(file)
      const done = (size) => {
        clearTimeout(timer)
        URL.revokeObjectURL(url)
        resolve(size)
      }
      const timer = setTimeout(() => done(null), 8000)
      v.preload = 'metadata'
      v.muted = true
      v.onloadedmetadata = () => done(v.videoWidth && v.videoHeight ? { w: v.videoWidth, h: v.videoHeight } : null)
      v.onerror = () => done(null)
      v.src = url
    })
  }

  // Instagram 向导：裁剪（默认 1:1）→ 编辑（封面）→ 说明。只点「下一步」，从不点「分享」。
  // 返回 true 表示到了说明页。比例没选上时停在裁剪页，不带着方形画面往下走。
  async function advanceInstagramWizard(selectors, { mode = 'video', videoFile = null, coverFile = null, warnings = [] } = {}) {
    const nextTexts = selectors.nextStepTexts || ['继续', '下一步', 'Next']
    const wiz = selectors.wizard || {}
    const wait = (ms) => new Promise((r) => setTimeout(r, ms))
    const until = async (fn, ms) => {
      const start = Date.now()
      while (Date.now() - start < ms) {
        if (cancelled) return null
        const v = fn()
        if (v) return v
        await wait(200)
      }
      return null
    }
    const shown = (el) => el.getClientRects().length > 0
    const textOf = (el) => (el.innerText || el.textContent || '').trim()
    const dialogs = () => [...document.querySelectorAll('[role="dialog"]')]
    const inDialogs = (sel) => dialogs().flatMap((d) => [...d.querySelectorAll(sel)])
    const buttonWith = (texts) =>
      inDialogs('div[role="button"], button').find((el) => shown(el) && texts.includes(textOf(el)))
    const atCaption = () => queryFirst(selectors.bodyEditor)
    const cropIcon = () => {
      const labels = (wiz.cropLabels || ['Select crop', '选择剪裁', '选择裁剪', '選擇裁切']).map((t) => t.toLowerCase())
      return inDialogs('svg[aria-label]').find(
        (el) => shown(el) && labels.includes((el.getAttribute('aria-label') || '').toLowerCase()),
      )
    }
    const clickNext = async () => {
      const btn = await until(() => buttonWith(nextTexts), 20000)
      if (!btn) return false
      btn.click()
      await wait(1200)
      return true
    }

    if (mode !== 'video') {
      for (let step = 0; step < 3 && !atCaption(); step += 1) {
        if (cancelled || !(await clickNext())) break
      }
      return Boolean(atCaption())
    }

    // 0. 视频会先弹一次「视频帖子现在以 Reels 分享」的说明
    await until(() => {
      const ok = buttonWith(wiz.noticeOkTexts || ['OK', '确定', '好', '好的'])
      if (ok) ok.click()
      return cropIcon() || atCaption()
    }, 30000)
    if (cancelled) return false

    // 1. 比例
    if (!atCaption()) {
      const size = videoFile ? await readVideoSize(videoFile) : null
      const ratio = size ? size.w / size.h : null
      const near = (r) => ratio !== null && Math.abs(ratio / r - 1) < 0.02
      const original = wiz.originalTexts || ['Original', '原始', '原图', '原始比例', '原始尺寸']
      const wanted = near(9 / 16) ? ['9:16', ...original] : near(16 / 9) ? ['16:9', ...original] : near(1) ? ['1:1'] : original
      // 预览框：包着视频、会裁掉溢出部分的那一层
      const previewRatio = () => {
        const video = inDialogs('video').find(shown)
        for (let el = video?.parentElement; el && el.getAttribute('role') !== 'dialog'; el = el.parentElement) {
          if (getComputedStyle(el).overflow !== 'visible' && el.clientHeight > 80) return el.clientWidth / el.clientHeight
        }
        return null
      }
      const icon = cropIcon()
      const findOption = () => {
        const leaves = inDialogs('span, div, button').filter((el) => el.children.length === 0 && shown(el))
        for (const t of wanted) {
          const hit = leaves.find((el) => textOf(el) === t)
          if (hit) return hit
        }
        return null
      }
      let option = null
      if (icon) {
        ;(icon.closest('button, [role="button"]') || icon.parentElement).click()
        option = await until(findOption, 4000)
      }
      if (!option) {
        warnings.push(`没能自动选画面比例，已停在裁剪这一步。请选 ${wanted[0]}，再点「下一步」，说明用下方按钮复制`)
        return false
      }
      ;(option.closest('button, [role="button"]') || option).click()
      if (ratio !== null) {
        const matches = () => previewRatio() !== null && Math.abs(previewRatio() / ratio - 1) < 0.06
        if (!(await until(matches, 3000))) {
          if (previewRatio() !== null) {
            warnings.push(`点了 ${textOf(option)}，但预览画面的比例不对，已停在裁剪这一步，请手动选 ${wanted[0]}`)
            return false
          }
          warnings.push(`已点选 ${textOf(option)}，但没能核对预览，请返回裁剪那一步看一眼比例`)
        }
      } else {
        warnings.push(`没读出视频尺寸，已按「${textOf(option)}」处理，请核对画面比例`)
      }
      await wait(400)
      if (!(await clickNext())) {
        warnings.push('没找到 Instagram 的「下一步」，请手动继续')
        return false
      }
    }

    // 2. 封面
    if (coverFile && !atCaption()) {
      const coverInput = await until(
        () =>
          inDialogs('input[type="file"]').find((el) => {
            const accept = (el.getAttribute('accept') || '').toLowerCase()
            return accept.includes('image') && !accept.includes('video')
          }),
        12000,
      )
      const pictures = () =>
        inDialogs('img, [style*="background-image"], video[poster]')
          .map((el) => el.currentSrc || el.poster || el.style.backgroundImage)
          .join('|')
      if (!coverInput) {
        warnings.push('没找到 Instagram 封面上传框，请返回「编辑」那一步手动选封面')
      } else {
        const before = pictures()
        const dt = new DataTransfer()
        dt.items.add(coverFile)
        coverInput.files = dt.files
        coverInput.dispatchEvent(new Event('input', { bubbles: true }))
        coverInput.dispatchEvent(new Event('change', { bubbles: true }))
        if (!(await until(() => pictures() !== before, 8000))) {
          warnings.push('封面已交给 Instagram，但没看到画面更新，请返回「编辑」那一步核对')
        }
        await wait(800)
      }
    }

    // 3. 到说明页
    for (let step = 0; step < 2 && !atCaption(); step += 1) {
      if (cancelled || !(await clickNext())) break
    }
    return Boolean(await until(atCaption, 8000))
  }

  async function openYoutubeUploadDialog(selectors) {
    if (queryFirst(selectors.videoFileInput)) return true
    const createTexts = selectors.createButtonTexts || ['创建', 'Create']
    const createBtn = [...document.querySelectorAll('ytcp-button, button, [role="button"]')].find((el) => {
      if (el.offsetParent === null) return false
      const t = (el.textContent || el.getAttribute('aria-label') || '').trim()
      return createTexts.includes(t)
    })
    if (!createBtn) return false
    createBtn.click()
    await new Promise((r) => setTimeout(r, 600))

    let uploadItem = queryFirst(selectors.uploadMenuItemSelectors || [])
    if (!uploadItem) {
      const menuTexts = selectors.uploadMenuTexts || ['上传视频', 'Upload videos']
      uploadItem = [...document.querySelectorAll('tp-yt-paper-item, [role="menuitem"]')].find((el) => {
        if (el.offsetParent === null) return false
        const t = (el.textContent || '').trim()
        return menuTexts.some((mt) => t.includes(mt))
      })
    }
    if (uploadItem) {
      uploadItem.click()
      await new Promise((r) => setTimeout(r, 900))
    }
    return Boolean(await waitForSelector(selectors.videoFileInput, 10000))
  }

  async function applyWechatCoverIfProvided(stagingDir, task, warnings) {
    if (!task.coverFile) return
    try {
      const stagedCover = await stageFileToOpfs(stagingDir, task.coverFile, 99, 1, task)
      const area = document.querySelector('#js_cover_description_area')
      const trigger =
        area?.querySelector('.js_imagedialog') ||
        document.querySelector('#js_cover_description_area .js_cover_btn_area')
      if (!trigger) {
        warnings.push('未找到公众号封面上传入口，请手动选择封面')
        return
      }
      trigger.click()

      let fileInput = null
      const dlgStart = Date.now()
      while (Date.now() - dlgStart < 6000) {
        const dlg = [...document.querySelectorAll('.weui-desktop-dialog, [role="dialog"]')].find(
          (el) => el.offsetParent !== null && el.querySelector('input[type="file"]'),
        )
        if (dlg) {
          fileInput = dlg.querySelector('input[type="file"][accept*="image"]') || dlg.querySelector('input[type="file"]')
          if (fileInput) break
        }
        await new Promise((r) => setTimeout(r, 250))
      }
      if (!fileInput) {
        warnings.push('已打开公众号图片库弹窗，但未定位到文件上传框，请手动上传封面')
        return
      }

      const dt = new DataTransfer()
      dt.items.add(stagedCover)
      fileInput.files = dt.files
      fileInput.dispatchEvent(new Event('input', { bubbles: true }))
      fileInput.dispatchEvent(new Event('change', { bubbles: true }))

      // Wait for upload to complete and click 「下一步」
      await new Promise((r) => setTimeout(r, 2200))
      const clickDialogBtn = async (labels, timeoutMs = 8000) => {
        const start = Date.now()
        while (Date.now() - start < timeoutMs) {
          const dlg = [...document.querySelectorAll('.weui-desktop-dialog, [role="dialog"]')].find(
            (el) => el.offsetParent !== null,
          )
          if (dlg) {
            const btn = [...dlg.querySelectorAll('button')].find(
              (b) =>
                b.offsetParent !== null &&
                !b.disabled &&
                !b.classList.contains('weui-desktop-btn_disabled') &&
                labels.includes((b.innerText || '').trim()),
            )
            if (btn) {
              btn.click()
              return true
            }
          }
          await new Promise((r) => setTimeout(r, 350))
        }
        return false
      }

      const nextOk = await clickDialogBtn(['下一步'], 8000)
      if (nextOk) {
        await new Promise((r) => setTimeout(r, 1200))
        const confirmOk = await clickDialogBtn(['确认', '完成', '确定'], 8000)
        if (!confirmOk) {
          warnings.push('封面已进入裁剪步骤，请手动点击「确认」完成封面设置')
        }
      } else {
        warnings.push('封面已上传至图片库，请手动选中并点击「下一步」确认')
      }
    } catch {
      warnings.push('公众号封面自动上传未完成，请手动选择封面')
    }
  }

  async function applyYoutubeThumbnailIfProvided(stagingDir, task, selectors, warnings) {
    if (!task.coverFile) return
    try {
      const stagedCover = await stageFileToOpfs(stagingDir, task.coverFile, 99, 1, task)
      const thumbInput = await waitForSelector(selectors.thumbnailFileInput || ['input#file-loader[type="file"]'], 10000)
      if (!thumbInput) {
        warnings.push('未定位到 YouTube 缩略图上传框，请手动上传封面')
        return
      }
      const dt = new DataTransfer()
      dt.items.add(stagedCover)
      thumbInput.files = dt.files
      thumbInput.dispatchEvent(new Event('input', { bubbles: true }))
      thumbInput.dispatchEvent(new Event('change', { bubbles: true }))
    } catch {
      warnings.push('YouTube 缩略图自动上传未完成，请手动确认')
    }
  }

  // ---------- Main Task Runner ----------
  async function runPublishTask(task, selectors) {
    cancelled = false
    lastTaskPayload = { task, selectors }
    const warnings = []
    const platform = task.platform || 'xhs'
    const platformName = task.platformName || '平台'
    const hudTitle = `Ooomni · ${platformName}发布助手`
    const maxTitle = task.maxTitleLength || 20

    // 1. Login check
    if (isLoginRequired(selectors)) {
      const msg = `检测到${platformName}尚未登录，请先在本页完成登录。`
      reportProgress(task.id, { status: 'login_required', message: msg })
      updateHud({
        title: hudTitle,
        status: 'warn',
        message: msg,
        safeNote: '插件不会采集任何密码、验证码或 Cookie，登录态完全保留在你本机浏览器中。',
        actions: [
          {
            label: '我已登录，继续注入素材',
            primary: true,
            onClick: () => chrome.runtime.sendMessage({ type: 'RESUME_AFTER_LOGIN' }),
          },
        ],
      })
      return
    }

    try {
      // 2. Platform-specific pre-upload preparation (tabs / modals)
      if (platform === 'xhs' || platform === 'douyin') {
        updateHud({
          title: hudTitle,
          status: 'working',
          message: task.mode === 'image' ? '正在切换到「上传/发布图文」…' : '正在切换到「上传/发布视频」…',
        })
        await switchPublishTabIfNeeded(task.mode, selectors)
      } else if (platform === 'instagram') {
        updateHud({
          title: hudTitle,
          status: 'working',
          message: '正在打开 Instagram「创建新帖子」窗口…',
        })
        await openInstagramCreateModal(selectors)
      } else if (platform === 'youtube') {
        updateHud({
          title: hudTitle,
          status: 'working',
          message: '正在打开 YouTube Studio 上传窗口…',
        })
        await openYoutubeUploadDialog(selectors)
      }

      // 3. Stage files into OPFS via streaming
      const stagingDir = await getStagingDir(true)
      const stagedFiles = []
      for (let i = 0; i < task.files.length; i += 1) {
        const file = await stageFileToOpfs(stagingDir, task.files[i], i, task.files.length, task)
        stagedFiles.push(file)
      }

      if (cancelled) return

      // 4. Inject OPFS disk File handles into official <input type="file">
      if (stagedFiles.length > 0) {
        updateHud({
          title: hudTitle,
          status: 'working',
          message: `正在将 ${stagedFiles.length} 个素材句柄注入${platformName}官方上传框…`,
          percent: 100,
          metaLeft: `${stagedFiles.length} 个文件已就绪`,
          metaRight: '零拷贝 DataTransfer 注入',
        })
        reportProgress(task.id, {
          status: 'injecting_files',
          message: `正在注入 ${stagedFiles.length} 个素材到${platformName}官方上传框…`,
        })

        const inputSelectors = task.mode === 'image' ? selectors.imageFileInput : selectors.videoFileInput
        if (platform === 'bilibili' && task.mode === 'video') {
          // B站投稿页是 micro-app，等 buploader SDK 初始化完成再注入，避免早期 change 事件被吞掉停在空上传页
          await waitForSelector(['input[type="file"][name="buploader"][accept*=".mp4"]'], 8000)
        }
        const fileInput = await waitForSelector(inputSelectors, 12000)
        if (!fileInput) {
          if (platform === 'wechat') {
            warnings.push('微信公众号视频/封面素材请点击顶部工具栏手动插入，已继续填充标题和正文')
          } else {
            throw new Error(`未找到${platformName}官方文件上传框（<input type="file">），请确认当前位于发布页，或在插件弹窗中更新选择器配置。`)
          }
        } else {
          const injectIntoInput = (targetInput) => {
            const dt = new DataTransfer()
            for (const f of stagedFiles) {
              dt.items.add(f)
            }
            targetInput.files = dt.files
            targetInput.dispatchEvent(new Event('input', { bubbles: true }))
            targetInput.dispatchEvent(new Event('change', { bubbles: true }))
          }

          injectIntoInput(fileInput)

          // B站若首次注入被 micro-app 吞掉（未进入稿件编辑页），自动重试 .bcc-upload-wrapper 与 buploader
          if (platform === 'bilibili' && task.mode === 'video') {
            for (let retry = 0; retry < 2; retry += 1) {
              if (cancelled) return
              const editorReady = await waitForSelector(selectors.titleInput, 3500)
              if (editorReady) break
              const fallbackInput =
                (retry === 0
                  ? document.querySelector('input[type="file"][name="buploader"][accept*=".mp4"]')
                  : queryFirst(inputSelectors)) || fileInput
              if (fallbackInput && document.contains(fallbackInput)) {
                injectIntoInput(fallbackInput)
              }
            }
          }
        }
      }

      // 5. Wait for editor form & fill title/body (graceful degradation if DOM changed)
      updateHud({
        title: hudTitle,
        status: 'working',
        message: `素材已交给${platformName}官方通道上传，正在等待文案编辑区加载…`,
        percent: 100,
        metaLeft: '官方分片直传中',
        metaRight: '等待填写标题与正文',
      })
      reportProgress(task.id, {
        status: 'filling_copy',
        message: '素材已注入，正在填充标题与正文…',
      })

      if (platform === 'instagram') {
        updateHud({ title: hudTitle, status: 'working', message: '正在选 Instagram 画面比例和封面…' })
        let igCover = null
        if (task.mode === 'video' && task.coverFile) {
          try {
            igCover = await stageFileToOpfs(stagingDir, task.coverFile, 99, 1, task)
          } catch {
            warnings.push('Instagram 封面没能读取，请手动选封面')
          }
        }
        const reachedCaption = await advanceInstagramWizard(selectors, {
          mode: task.mode,
          videoFile: task.mode === 'video' ? stagedFiles[0] : null,
          coverFile: igCover,
          warnings,
        })
        if (cancelled) return
        const caption = composeCaptionText(task.title, task.body, task.hashtags)
        const captionEl = reachedCaption ? await waitForSelector(selectors.bodyEditor, 15000) : null
        if (captionEl && caption) {
          await fillBodyEditor(captionEl, caption, 'instagram')
          if (caption.length > 2200) {
            warnings.push(`Instagram 说明共 ${caption.length} 字符（上限 2200 字），请确认未截断`)
          }
        } else if (caption) {
          warnings.push('未自动定位到 Instagram 说明框，已降级为下方一键复制按钮')
        }
      } else if (platform === 'x') {
        const postText = composeCaptionText(task.title, task.body, task.hashtags)
        const editorEl = await waitForSelector(selectors.bodyEditor, 12000)
        if (editorEl && postText) {
          await fillBodyEditor(editorEl, postText, 'x')
          if (postText.length > 280) {
            warnings.push(`推文共 ${postText.length} 字符（免费账号上限 280 字，X Premium 可发长文），请核对`)
          }
        } else if (postText) {
          warnings.push('未自动定位到 X 推文输入框，已降级为下方一键复制按钮')
        }
      } else if (platform === 'youtube') {
        const titleEl = await waitForSelector(selectors.titleInput, 25000)
        if (titleEl && task.title) {
          await fillBodyEditor(titleEl, task.title, 'youtube')
          if (task.title.length > 100) {
            warnings.push(`YouTube 标题共 ${task.title.length} 字符（上限 100 字），请确认未截断`)
          }
        } else if (task.title) {
          warnings.push('未自动定位到 YouTube 标题框，已降级为下方一键复制按钮')
        }

        const descText = composeCaptionText('', task.body, task.hashtags)
        const bodyEl = await waitForSelector(selectors.bodyEditor, 10000)
        if (bodyEl && descText) {
          await fillBodyEditor(bodyEl, descText, 'youtube')
        } else if (descText) {
          warnings.push('未自动定位到 YouTube 简介框，已降级为下方一键复制按钮')
        }

        if (task.coverFile) {
          await applyYoutubeThumbnailIfProvided(stagingDir, task, selectors, warnings)
        }
      } else if (platform === 'wechat') {
        const titleEl = await waitForSelector(selectors.titleInput, 15000)
        const pmTitle = [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].find(
          (el) => (el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '').includes('标题'),
        )
        if ((pmTitle || titleEl) && task.title) {
          if (titleEl) setNativeInputValue(titleEl, task.title)
          if (pmTitle) await fillBodyEditor(pmTitle, task.title, 'wechat')
          if (task.title.length > 64) {
            warnings.push(`公众号标题共 ${task.title.length} 字符（上限 64 字），请确认输入框未超限`)
          }
        } else if (task.title) {
          warnings.push('未自动定位到公众号标题框，已降级为下方一键复制按钮')
        }

        if (task.meta?.author) {
          const authorEl = await waitForSelector(['#author', 'input[placeholder*="作者"]'], 2500)
          if (authorEl) setNativeInputValue(authorEl, task.meta.author)
        }

        // 公众号正文 ProseMirror（避开带「请输入标题」placeholder 的那个）
        const editors = [...document.querySelectorAll('.ProseMirror[contenteditable="true"]')].filter(
          (el) => !(el.getAttribute('placeholder') || el.getAttribute('data-placeholder') || '').includes('标题'),
        )
        const bodyEl = editors[editors.length - 1] || (await waitForSelector(selectors.bodyEditor, 10000))
        const fullBody = composeCaptionText('', task.body, task.hashtags)
        if (bodyEl && (task.bodyHtml || fullBody)) {
          if (task.bodyHtml) {
            await fillWechatHtmlBody(bodyEl, task.bodyHtml, fullBody)
          } else {
            await fillBodyEditor(bodyEl, fullBody, 'wechat')
          }
        } else if (task.bodyHtml || fullBody) {
          warnings.push('未自动定位到公众号正文编辑器，已降级为下方一键复制按钮')
        }

        if (task.meta?.digest) {
          const digestEl = await waitForSelector(selectors.digestInput || ['#js_description', 'textarea[placeholder*="摘要"]'], 3000)
          if (digestEl) {
            setNativeInputValue(digestEl, task.meta.digest.slice(0, 120))
          } else {
            warnings.push('未自动定位到公众号摘要输入框，请手动粘贴摘要')
          }
        }

        if (task.coverFile) {
          updateHud({
            title: hudTitle,
            status: 'working',
            message: '正在通过 OPFS 上传微信公众号封面图…',
            percent: 100,
            metaLeft: task.coverFile.name,
            metaRight: '上传封面中',
          })
          await applyWechatCoverIfProvided(stagingDir, task, warnings)
        }
      } else if (platform === 'bilibili') {
        const titleEl = await waitForSelector(selectors.titleInput, 25000)
        if (titleEl && task.title) {
          setNativeInputValue(titleEl, task.title)
          if (task.title.length > 80) {
            warnings.push(`B站标题共 ${task.title.length} 字符（上限 80 字），请确认输入框未超限`)
          }
        } else if (task.title) {
          warnings.push('未自动定位到 B站标题输入框，已降级为下方一键复制按钮')
        }

        const bodyEl = await waitForSelector(selectors.bodyEditor, 10000)
        if (bodyEl && task.body) {
          await fillBodyEditor(bodyEl, task.body, 'bilibili')
        } else if (task.body) {
          warnings.push('未自动定位到 B站简介编辑框，已降级为下方一键复制按钮')
        }

        // B站标签逐个输入 + 回车确认（等待异步接口校验完成，兼容慢网环境，避免触发「标签正在请求校验中」）
        const tags = (task.hashtags || []).map((t) => String(t || '').trim().replace(/^#+/, '')).filter(Boolean).slice(0, 10)
        if (tags.length > 0) {
          const tagInput = queryFirst(selectors.tagInput || [])
          if (tagInput) {
            const getExistingTags = () =>
              [...document.querySelectorAll('.tag-pre-wrp .label-item-v2-content')].map((el) =>
                (el.innerText || el.textContent || '').trim(),
              )
            const hasPendingToast = () =>
              [...document.querySelectorAll('.bcc-message, [class*="toast"], [class*="message"]')].some(
                (el) => el.offsetParent !== null && /正在请求校验中/.test(el.innerText || ''),
              )
            const failedTags = []

            for (const tag of tags) {
              if (cancelled) break
              if (getExistingTags().includes(tag)) continue

              let added = false
              for (let attempt = 0; attempt < 2 && !added; attempt += 1) {
                // 若上一条仍在校验中，先等提示消失再输入
                const busyWaitStart = Date.now()
                while (hasPendingToast() && Date.now() - busyWaitStart < 6000) {
                  if (cancelled) break
                  await new Promise((r) => setTimeout(r, 250))
                }
                if (cancelled) break

                const beforeCount = getExistingTags().length
                tagInput.focus()
                setNativeInputValue(tagInput, tag)
                // B站只监听 keydown Enter；不要再发 keyup Enter 避免重复触发校验
                tagInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }))

                const waitStart = Date.now()
                let sawBusyToast = false
                while (Date.now() - waitStart < 10000) {
                  if (cancelled) break
                  const currentTags = getExistingTags()
                  if ((currentTags.length > beforeCount || currentTags.includes(tag)) && (tagInput.value || '') === '') {
                    added = true
                    break
                  }
                  if (hasPendingToast()) {
                    sawBusyToast = true
                    break
                  }
                  await new Promise((r) => setTimeout(r, 120))
                }

                if (!added && sawBusyToast) {
                  await new Promise((r) => setTimeout(r, 1200))
                }
              }

              if (added) {
                await new Promise((r) => setTimeout(r, 250))
              } else {
                failedTags.push(tag)
              }
            }

            if (failedTags.length > 0) {
              warnings.push(`B站有 ${failedTags.length} 个标签未能自动确认（${failedTags.join('、')}），请手动补填`)
            }
          } else {
            warnings.push('未定位到 B站标签输入框，请手动填入标签')
          }
        }

        if (task.coverFile) {
          updateHud({
            title: hudTitle,
            status: 'working',
            message: '正在通过 OPFS 注入 B站 自定义封面…',
            percent: 100,
            metaLeft: task.coverFile.name,
            metaRight: '上传封面中',
          })
          await applyVideoCoverIfProvided(stagingDir, task, selectors, warnings)
        }
      } else {
        // 小红书 / 抖音
        const titleEl = await waitForSelector(selectors.titleInput, 25000)
        if (titleEl && task.title) {
          setNativeInputValue(titleEl, task.title)
          if (task.title.length > maxTitle) {
            warnings.push(`标题共 ${task.title.length} 字符（${platformName}上限 ${maxTitle} 字，英文通常按半字折算），请确认输入框未超限`)
          }
        } else if (task.title) {
          warnings.push('未自动定位到标题输入框，已降级为下方一键复制按钮')
        }

        const bodyEl = await waitForSelector(selectors.bodyEditor, 10000)
        if (bodyEl && (task.body || (task.hashtags && task.hashtags.length > 0))) {
          if (task.body) {
            await fillBodyEditor(bodyEl, task.body, platform)
          }
          if (task.hashtags && task.hashtags.length > 0) {
            updateHud({
              title: hudTitle,
              status: 'working',
              message: `正在逐个联想并应用 ${task.hashtags.length} 个官方 #话题标签…`,
              percent: 100,
              metaLeft: '话题联想中',
              metaRight: `${task.hashtags.length} 个标签`,
            })
            await insertOfficialHashtags(bodyEl, task.hashtags, platform, selectors)
          }
        } else if (task.body) {
          warnings.push('未自动定位到正文编辑器，已降级为下方一键复制按钮')
        }

        // 5.5 Apply video cover if selected
        if (task.coverFile && task.mode === 'video') {
          updateHud({
            title: hudTitle,
            status: 'working',
            message: `正在通过 OPFS 注入${platformName}自定义封面…`,
            percent: 100,
            metaLeft: task.coverFile.name,
            metaRight: '上传封面中',
          })
          await applyVideoCoverIfProvided(stagingDir, task, selectors, warnings)
        }

        // 5.6 Apply publish metadata (定时发布、可见范围、原创声明二次确认、保存权限等)
        await applyPlatformMetadata(task, selectors, warnings)
      }

      // 6. Done — strictly stop before clicking Publish (Safety Red Line #1)
      const doneMsg =
        warnings.length > 0
          ? '素材已注入，部分文案需手动补充，请核对后手动点击发布。'
          : `素材与标题正文已全部就绪！请核对封面、话题与内容后，手动点击「发布」。`

      reportProgress(task.id, {
        status: 'ready_for_human',
        message: doneMsg,
        warnings,
      })

      updateHud({
        title: hudTitle,
        status: warnings.length > 0 ? 'warn' : 'ok',
        message: doneMsg,
        warnings,
        safeNote: '安全模式已生效：插件绝不自动点击最终发布按钮。如需定时发布，请直接勾选页面下方官方「定时发布」。',
        actions: [
          ...buildCopyActions(task.title, task.body),
          {
            label: '清理 OPFS 缓存',
            onClick: async () => {
              await clearOpfsStaging()
              updateHud({
                title: hudTitle,
                status: 'ok',
                message: 'OPFS 临时缓存已清理完成。',
                safeNote: '当前页面已加载的素材不受影响，可继续核对发布。',
                actions: buildCopyActions(task.title, task.body),
              })
            },
          },
        ],
      })
    } catch (err) {
      if (cancelled) return
      const errMsg = String(err?.message || err)
      reportProgress(task.id, { status: 'error', message: errMsg })
      updateHud({
        title: hudTitle,
        status: 'warn',
        message: `处理中断：${errMsg}`,
        actions: [
          ...buildCopyActions(task.title, task.body),
          {
            label: '重试注入',
            primary: true,
            onClick: () => {
              if (lastTaskPayload) {
                runPublishTask(lastTaskPayload.task, lastTaskPayload.selectors)
              }
            },
          },
        ],
      })
    }
  }

  // ---------- Read-Only Analytics Scraping (DevTools Verified) ----------
  let analyticsCancelled = false

  // 不带问号后面的部分：公众号的网址里有会话 token
  function pageAddress() {
    return window.location.origin + window.location.pathname
  }

  function isCaptchaRequired(selectors) {
    for (const sel of selectors.captchaSelectors || []) {
      const el = document.querySelector(sel)
      if (el && el.offsetParent !== null) return true
    }
    const bodyText = (document.body?.innerText || '').slice(0, 600)
    if (bodyText.includes('安全验证') || bodyText.includes('拖动下方滑块') || bodyText.includes('请完成验证')) {
      return true
    }
    return false
  }

  function parseMetricNumber(raw) {
    if (raw == null) return null
    const s = String(raw).trim().replace(/,/g, '')
    if (!s || s === '-' || s === '--') return null
    const m = s.match(/^([\d.]+)\s*([万wW千kKM亿])?$/)
    if (!m) return null
    let n = parseFloat(m[1])
    if (Number.isNaN(n)) return null
    if (m[2] === '万' || m[2] === 'w' || m[2] === 'W') n *= 10000
    if (m[2] === '千' || m[2] === 'k' || m[2] === 'K') n *= 1000
    if (m[2] === 'M') n *= 1000000
    if (m[2] === '亿') n *= 100000000
    return Math.round(n)
  }

  function parseMetricPercent(raw) {
    if (raw == null) return null
    const s = String(raw).trim()
    if (!s || s === '-' || s === '--') return null
    const m = s.match(/^([\d.]+)\s*%$/)
    if (!m) return null
    const n = parseFloat(m[1])
    return Number.isNaN(n) ? null : n
  }

  function parseWatchSeconds(raw) {
    if (raw == null) return null
    const s = String(raw).trim()
    if (!s || s === '-' || s === '--') return null
    const minSec = s.match(/^(\d+)\s*分\s*(\d+)\s*秒$/)
    if (minSec) return Number(minSec[1]) * 60 + Number(minSec[2])
    const secOnly = s.match(/^([\d.]+)\s*[sS秒]$/)
    if (secOnly) return Math.round(parseFloat(secOnly[1]))
    return null
  }

  function normalizeDouyinTime(raw) {
    const s = String(raw || '').trim()
    const m = s.match(/(\d{4})年(\d{1,2})月(\d{1,2})日\s*(\d{1,2}:\d{2})/)
    if (!m) return s
    return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')} ${m[4]}`
  }

  function findScrollContainer(preferredSelector, itemSelector) {
    if (preferredSelector) {
      const el = document.querySelector(preferredSelector)
      if (el && el.scrollHeight > el.clientHeight) return el
    }
    const sample = document.querySelector(itemSelector)
    let cur = sample?.parentElement
    while (cur && cur !== document.body && cur !== document.documentElement) {
      const st = getComputedStyle(cur)
      if ((st.overflowY === 'auto' || st.overflowY === 'scroll') && cur.scrollHeight > cur.clientHeight + 20) {
        return cur
      }
      cur = cur.parentElement
    }
    return document.scrollingElement || document.documentElement
  }

  async function scrollToLoadItems(preferredContainerSelector, itemSelector, limit, maxScrolls = 14) {
    let lastCount = document.querySelectorAll(itemSelector).length
    let stagnantRounds = 0

    for (let i = 0; i < maxScrolls; i += 1) {
      if (analyticsCancelled) throw new Error('数据同步已取消')
      if (lastCount >= limit) break
      const scroller = findScrollContainer(preferredContainerSelector, itemSelector)
      if (!scroller) break
      scroller.scrollTop = scroller.scrollHeight
      await new Promise((r) => setTimeout(r, 950))
      const nextCount = document.querySelectorAll(itemSelector).length
      if (nextCount > lastCount) {
        lastCount = nextCount
        stagnantRounds = 0
      } else {
        stagnantRounds += 1
        if (stagnantRounds >= 2) break
      }
    }
  }

  async function scrapeXhsNoteManager(selectors, limit) {
    const a = selectors.analytics || {}
    const cardSel = a.noteCard || '.note-card'
    await waitForSelector([cardSel], 12000)
    await scrollToLoadItems(a.listScrollContainer || '.content', cardSel, limit)

    const cards = [...document.querySelectorAll(cardSel)].slice(0, limit)
    const items = cards.map((card) => {
      let noteId = null
      try {
        const imp = JSON.parse(card.getAttribute('data-impression') || '{}')
        noteId = imp?.noteTarget?.value?.noteId || null
      } catch {
        // ignore
      }
      const title = card.querySelector(a.noteTitle || '.note-card__title')?.textContent?.trim() || ''
      const publishTime = card.querySelector(a.noteTime || '.note-card__row--time')?.textContent?.trim() || ''
      const coverText = card.querySelector(a.noteCover || '.note-card__cover')?.innerText?.trim() || ''
      const durationMatch = coverText.match(/\d{1,2}:\d{2}(?::\d{2})?/)
      const duration = durationMatch ? durationMatch[0] : null
      const coverUrl = card.querySelector('img.content, .note-card__cover img')?.getAttribute('src') || ''
      const sticky = Boolean(card.querySelector(a.noteStickyBadge || '.note-card__cover-top-badge'))
      const redTag = card.querySelector(a.noteRedTag || '.note-card__tag--red')?.textContent?.trim() || ''
      const stats = [...card.querySelectorAll(a.noteStat || '.note-card__stat')].map((el) =>
        parseMetricNumber(el.textContent),
      )

      return {
        platform: 'xhs',
        id: noteId,
        title,
        publishTime,
        duration,
        coverUrl,
        sticky,
        auditStatus: redTag || 'published',
        metrics: {
          views: stats[0] ?? null,
          comments: stats[1] ?? null,
          likes: stats[2] ?? null,
          collects: stats[3] ?? null,
          shares: stats[4] ?? null,
          impressions: null,
          coverCtr: null,
          newFollowers: null,
          avgWatchSec: null,
          danmaku: null,
        },
      }
    })

    return {
      ok: true,
      platform: 'xhs',
      source: 'note-manager',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  async function scrapeXhsDataAnalysis(selectors, limit) {
    const a = selectors.analytics || {}
    const rowSel = a.dataTableRows || 'tbody tr'
    await waitForSelector([rowSel], 10000)

    const headers = [...document.querySelectorAll(a.dataTableHeaders || 'thead th')].map((el) =>
      (el.textContent || '').trim(),
    )
    const rows = [...document.querySelectorAll(rowSel)].slice(0, limit)
    const items = rows
      .map((tr) => {
        const tds = [...tr.querySelectorAll('td')]
        if (tds.length < 3) return null
        const infoText = (tds[0]?.innerText || '').trim()
        const timeMatch = infoText.match(/发布于\s*(\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2})/)
        const publishTime = timeMatch ? timeMatch[1] : ''
        const title = infoText.replace(/发布于\s*\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}.*/s, '').trim()

        const colMap = {}
        headers.forEach((h, idx) => {
          if (idx > 0 && tds[idx]) {
            colMap[h] = (tds[idx].textContent || '').trim()
          }
        })

        return {
          title,
          publishTime,
          metrics: {
            impressions: parseMetricNumber(colMap['曝光']),
            views: parseMetricNumber(colMap['观看']),
            coverCtr: parseMetricPercent(colMap['封面点击率']),
            likes: parseMetricNumber(colMap['点赞']),
            comments: parseMetricNumber(colMap['评论']),
            collects: parseMetricNumber(colMap['收藏']),
            newFollowers: parseMetricNumber(colMap['涨粉']),
            shares: parseMetricNumber(colMap['分享']),
            avgWatchSec: parseWatchSeconds(colMap['人均观看时长']),
            danmaku: parseMetricNumber(colMap['弹幕']),
          },
        }
      })
      .filter(Boolean)

    return {
      ok: true,
      platform: 'xhs',
      source: 'data-analysis',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  async function scrapeDouyinContentManage(selectors, limit) {
    const a = selectors.analytics || {}
    const cardSel = a.workCard || 'article[class*="creator-work-card-"]'
    await waitForSelector([cardSel], 14000)
    await scrollToLoadItems(a.listScrollContainer || '[class*="list-scroll-"]', cardSel, limit)

    const cards = [...document.querySelectorAll(cardSel)].slice(0, limit)
    const usedIds = new Set()
    const items = cards.map((card) => {
      const rawText = card.querySelector(a.workTitle || '[class*="creator-work-card__title-"]')?.textContent?.trim() || ''
      const firstLine = rawText.split('\n')[0].trim()
      const publishRaw = card.querySelector(a.workPublish || '[class*="creator-work-card__publish-"]')?.textContent?.trim() || ''
      const publishTime = normalizeDouyinTime(publishRaw)
      const durationRaw = card.querySelector(a.workDuration || '[class*="creator-work-card__summary-"]')?.textContent?.trim() || ''
      const durationMatch = durationRaw.match(/\d{1,2}:\d{2}(?::\d{2})?/)
      const duration = durationMatch ? durationMatch[0] : null
      const coverUrl = card.querySelector(a.workCoverImg || 'img[class*="creator-work-card__image-"]')?.getAttribute('src') || ''

      const metrics = {
        views: null,
        likes: null,
        comments: null,
        shares: null,
        collects: null,
        completionRate: null,
        bounce2sRate: null,
        newFollowers: null,
        coverCtr: null,
        avgPlayRatio: null,
        danmaku: null,
      }

      for (const item of card.querySelectorAll(a.metricItem || '[class*="metric-item-container-"]')) {
        const label = item.querySelector(a.metricLabel || '[class*="metric-label-"]')?.textContent?.trim()
        const val = item.querySelector(a.metricValue || '[class*="metric-value-"]')?.textContent?.trim()
        if (!label || val == null) continue
        if (label === '播放') metrics.views = parseMetricNumber(val)
        else if (label === '点赞') metrics.likes = parseMetricNumber(val)
        else if (label === '评论') metrics.comments = parseMetricNumber(val)
        else if (label === '分享') metrics.shares = parseMetricNumber(val)
        else if (label === '收藏') metrics.collects = parseMetricNumber(val)
        else if (label === '完播率') metrics.completionRate = parseMetricPercent(val)
        else if (label === '2秒跳出率') metrics.bounce2sRate = parseMetricPercent(val)
        else if (label === '吸粉量') metrics.newFollowers = parseMetricNumber(val)
        else if (label === '封面点击率') metrics.coverCtr = parseMetricPercent(val)
        else if (label === '平均播放占比') metrics.avgPlayRatio = parseMetricPercent(val)
        else if (label === '弹幕') metrics.danmaku = parseMetricNumber(val)
      }

      // 编号不能带排第几条，不然发了新作品，旧作品的编号就全变了
      let id = `dy_${publishTime.replace(/\D/g, '')}`
      while (usedIds.has(id)) id += '_'
      usedIds.add(id)

      return {
        platform: 'douyin',
        id,
        title: firstLine,
        rawText,
        publishTime,
        duration,
        coverUrl,
        auditStatus: 'published',
        metrics,
      }
    })

    return {
      ok: true,
      platform: 'douyin',
      source: 'content-manage',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  // ---------- Instagram / YouTube / X Read-Only Analytics ----------
  function resolveInstagramProfileHref() {
    const profileLink = [...document.querySelectorAll('a[href^="/"]')].find((a) =>
      a.querySelector('img[alt*="profile"], img[alt*="头像"]'),
    )
    return profileLink?.getAttribute('href') || null
  }

  async function scrapeInstagramProfile(selectors, limit) {
    const a = selectors.analytics || {}
    const linkSel = a.postLink || 'a[href*="/p/"], a[href*="/reel/"]'
    await new Promise((r) => setTimeout(r, 1200))
    await scrollToLoadItems(null, linkSel, limit, 8)

    const headerText = (document.querySelector(a.profileHeader || 'header')?.innerText || '').trim()
    const links = [...document.querySelectorAll(linkSel)].slice(0, limit)
    const items = links.map((el) => {
      const href = el.getAttribute('href') || ''
      const m = href.match(/\/(p|reel)\/([^/]+)/)
      const shortcode = m ? m[2] : href
      const kind = m && m[1] === 'reel' ? 'reel' : 'post'
      const img = el.querySelector('img')
      const alt = (img?.getAttribute('alt') || '').trim()
      const coverUrl = img?.getAttribute('src') || ''
      return {
        platform: 'instagram',
        id: shortcode,
        kind,
        url: href.startsWith('http') ? href : `https://www.instagram.com${href}`,
        title: alt.split('\n')[0].slice(0, 80) || `${kind.toUpperCase()} ${shortcode}`,
        rawText: alt,
        publishTime: '',
        duration: null,
        coverUrl,
        auditStatus: 'published',
        metrics: {
          views: null,
          likes: null,
          comments: null,
          collects: null,
          shares: null,
        },
      }
    })

    return {
      ok: true,
      platform: 'instagram',
      source: 'profile',
      sourceUrl: pageAddress(),
      accountSummary: headerText.slice(0, 240),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  function resolveYoutubeChannelId() {
    const m = window.location.pathname.match(/\/channel\/([^/]+)/)
    return m ? m[1] : null
  }

  async function scrapeYoutubeContentList(selectors, limit) {
    const a = selectors.analytics || {}
    const rowSel = a.videoRow || 'ytcp-video-row'
    await new Promise((r) => setTimeout(r, 1500))
    const rows = [...document.querySelectorAll(rowSel)].slice(0, limit)
    const items = rows.map((row) => {
      const titleEl = row.querySelector(a.videoTitle || '#video-title, a#video-title')
      const title = (titleEl?.textContent || '').trim()
      const href = row.querySelector('a#video-title')?.getAttribute('href') || ''
      const idMatch = href.match(/\/video\/([^/]+)/)
      const videoId = idMatch ? idMatch[1] : null
      const dateRaw = (row.querySelector(a.videoDate || '.tablecell-date')?.innerText || '').trim().split('\n')[0].trim()
      const visibility = (row.querySelector(a.videoVisibility || '.tablecell-visibility')?.innerText || '').trim().split('\n')[0].trim()
      const viewsRaw = (row.querySelector(a.videoViews || '.tablecell-views')?.innerText || '').trim().split('\n')[0].trim()
      const commentsRaw = (row.querySelector(a.videoComments || '.tablecell-comments')?.innerText || '').trim().split('\n')[0].trim()
      const likesText = (row.querySelector(a.videoLikes || '.tablecell-likes')?.innerText || '').trim()
      const likesLines = likesText.split('\n').map((s) => s.trim()).filter(Boolean)
      const likesCount = likesLines.find((l) => !l.includes('%') && /^\d/.test(l)) || null
      const coverUrl = row.querySelector('img')?.getAttribute('src') || ''

      return {
        platform: 'youtube',
        id: videoId,
        url: videoId ? `https://www.youtube.com/watch?v=${videoId}` : '',
        title,
        publishTime: dateRaw,
        duration: null,
        coverUrl,
        auditStatus: visibility || 'published',
        metrics: {
          views: parseMetricNumber(viewsRaw),
          likes: parseMetricNumber(likesCount),
          comments: parseMetricNumber(commentsRaw),
          collects: null,
          shares: null,
        },
      }
    })

    return {
      ok: true,
      platform: 'youtube',
      source: window.location.pathname.includes('/short') ? 'studio-shorts' : 'studio-videos',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  function resolveXProfileHref() {
    const direct = document.querySelector('[data-testid="AppTabBar_Profile_Link"]')?.getAttribute('href')
    if (direct) return direct
    const navMatch = [...document.querySelectorAll('nav a[href^="/"]')].find((a) => {
      const t = (a.textContent || a.getAttribute('aria-label') || '').trim()
      return t === 'Profile' || t === '个人资料'
    })
    return navMatch?.getAttribute('href') || null
  }

  function parseXMetricFromAria(aria, patterns) {
    for (const re of patterns) {
      const m = String(aria || '').match(re)
      if (m) return parseMetricNumber(m[1])
    }
    return null
  }

  async function scrapeXProfile(selectors, limit) {
    const a = selectors.analytics || {}
    const artSel = a.article || 'article'
    await waitForSelector([artSel], 12000)

    const handle = window.location.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase()
    const seen = new Map()

    for (let round = 0; round < 10; round += 1) {
      if (analyticsCancelled) throw new Error('数据同步已取消')
      for (const art of document.querySelectorAll(artSel)) {
        const linkEl = art.querySelector(a.statusLink || 'a[href*="/status/"]')
        const href = linkEl?.getAttribute('href') || ''
        const m = href.match(/^\/([^/]+)\/status\/(\d+)/)
        if (!m) continue
        // Only read user's own posts
        if (handle && m[1].toLowerCase() !== handle) continue
        const statusId = m[2]
        if (seen.has(statusId)) continue

        const timeEl = art.querySelector('time')
        const publishTime = timeEl?.getAttribute('datetime') || ''
        const textEl = art.querySelector(a.tweetText || '[data-testid="tweetText"]') || art.querySelector('[lang]')
        const rawText = (textEl?.innerText || '').trim()
        const firstLine = rawText.split('\n')[0].trim()

        const metrics = {
          views: null,
          likes: null,
          comments: null,
          collects: null,
          shares: null,
        }

        for (const btn of art.querySelectorAll('[role="group"] button, [role="group"] a')) {
          const aria = btn.getAttribute('aria-label') || ''
          const txt = (btn.innerText || '').trim()
          if (/repl(y|ies)|回复/i.test(aria)) {
            metrics.comments = parseXMetricFromAria(aria, [/([\d.,]+[万wWkKmM]?)\s*(?:repl|回复)/i]) ?? parseMetricNumber(txt) ?? 0
          } else if (/repost|转帖/i.test(aria)) {
            metrics.shares = parseXMetricFromAria(aria, [/([\d.,]+[万wWkKmM]?)\s*(?:repost|转帖)/i]) ?? parseMetricNumber(txt) ?? 0
          } else if (/like|喜欢/i.test(aria)) {
            metrics.likes = parseXMetricFromAria(aria, [/([\d.,]+[万wWkKmM]?)\s*(?:like|喜欢)/i]) ?? parseMetricNumber(txt) ?? 0
          } else if (/view|查看/i.test(aria)) {
            metrics.views = parseXMetricFromAria(aria, [/([\d.,]+[万wWkKmM]?)\s*(?:view|次查看|查看)/i]) ?? parseMetricNumber(txt)
          } else if (/bookmark|书签/i.test(aria)) {
            metrics.collects = parseXMetricFromAria(aria, [/([\d.,]+[万wWkKmM]?)\s*(?:bookmark|书签)/i]) ?? parseMetricNumber(txt)
          }
        }

        seen.set(statusId, {
          platform: 'x',
          id: statusId,
          url: `https://x.com${href}`,
          title: firstLine.slice(0, 80) || `Post ${statusId}`,
          rawText,
          publishTime,
          duration: null,
          coverUrl: art.querySelector('img[src*="pbs.twimg.com/media"]')?.getAttribute('src') || '',
          auditStatus: 'published',
          metrics,
        })
        if (seen.size >= limit) break
      }
      if (seen.size >= limit) break
      window.scrollBy(0, window.innerHeight * 1.4)
      await new Promise((r) => setTimeout(r, 900))
    }

    return {
      ok: true,
      platform: 'x',
      source: 'profile',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items: [...seen.values()].slice(0, limit),
    }
  }

  async function scrapeBilibiliArticleManager(selectors, limit) {
    const a = selectors.analytics || {}
    const cardSel = a.card || '.article-card, .bcc-article-card, [class*="article-card"]'
    await new Promise((r) => setTimeout(r, 1500))
    await scrollToLoadItems(null, cardSel, limit, 8)

    const cards = [...document.querySelectorAll(cardSel)].slice(0, limit)
    const items = cards.map((card, idx) => {
      const titleEl = card.querySelector(a.title || '.meta-title a, .name, [class*="meta-title"]')
      const title = (titleEl?.textContent || '').trim()
      const href = titleEl?.getAttribute?.('href') || card.querySelector('a[href*="bilibili.com/video/"]')?.getAttribute('href') || ''
      const bvMatch = href.match(/(BV[0-9A-Za-z]+)/)
      const bvid = bvMatch ? bvMatch[1] : `bili_${idx}`
      const publishRaw = (card.querySelector(a.time || '.pubdate .date, .pubdate-ip, .meta-time')?.textContent || '').trim()
      const publishTime = normalizeDouyinTime(publishRaw)
      const durationRaw = (card.querySelector(a.duration || '.duration, .cover-duration')?.textContent || '').trim()
      const durationMatch = durationRaw.match(/\d{1,2}:\d{2}(?::\d{2})?/)
      const coverUrl = card.querySelector('img')?.getAttribute('src') || ''

      const metrics = {
        views: null,
        danmaku: null,
        comments: null,
        coins: null,
        collects: null,
        likes: null,
        shares: null,
      }

      const statEls = [...card.querySelectorAll(a.statItem || '.meta-footer .view-stat, .meta-footer [title]')]
      for (const el of statEls) {
        const label = (el.getAttribute('title') || el.getAttribute('aria-label') || el.className || '').toLowerCase()
        const num = parseMetricNumber(el.textContent)
        if (num == null) continue
        if (label.includes('播放') || label.includes('view') || label.includes('play')) metrics.views = num
        else if (label.includes('弹幕') || label.includes('danmaku') || label.includes('dm')) metrics.danmaku = num
        else if (label.includes('评论') || label.includes('comment') || label.includes('reply')) metrics.comments = num
        else if (label.includes('硬币') || label.includes('投币') || label.includes('coin')) metrics.coins = num
        else if (label.includes('收藏') || label.includes('fav') || label.includes('collect')) metrics.collects = num
        else if (label.includes('点赞') || label.includes('like')) metrics.likes = num
        else if (label.includes('分享') || label.includes('share')) metrics.shares = num
      }

      return {
        platform: 'bilibili',
        id: bvid,
        url: href.startsWith('http') ? href : href.startsWith('//') ? `https:${href}` : bvMatch ? `https://www.bilibili.com/video/${bvid}` : '',
        title,
        publishTime,
        duration: durationMatch ? durationMatch[0] : null,
        coverUrl: coverUrl.startsWith('//') ? `https:${coverUrl}` : coverUrl,
        auditStatus: 'published',
        metrics,
      }
    })

    return {
      ok: true,
      platform: 'bilibili',
      source: 'upload-manager',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  function resolveWechatToken() {
    try {
      return new URL(window.location.href).searchParams.get('token') || null
    } catch {
      return null
    }
  }

  async function scrapeWechatPublishList(selectors, limit) {
    const a = selectors.analytics || {}
    const cardSel = a.card || '.weui-desktop-mass__content'
    await new Promise((r) => setTimeout(r, 1500))

    const cards = [...document.querySelectorAll(cardSel)].slice(0, limit)
    const items = cards
      .map((card, idx) => {
        const titleLink = card.querySelector(a.titleLink || 'a[href*="mp.weixin.qq.com/s"]')
        const titleRaw = (titleLink?.innerText || '').trim()
        const title = titleRaw.split('\n')[0].trim()
        const href = titleLink?.getAttribute('href') || ''
        if (!title && !href) return null
        const publishTime = (card.querySelector(a.time || '.weui-desktop-mass__time')?.textContent || '').trim()
        const idMatch = href.match(/\/s\/([^/?#]+)/)
        const articleId = idMatch ? idMatch[1] : `wx_${idx}`

        const metrics = {
          views: null,
          likes: null,
          shares: null,
          recommends: null,
          comments: null,
          underlines: null,
          reprints: null,
          collects: null,
        }

        for (const wrap of card.querySelectorAll(a.tooltipWrap || '.weui-desktop-tooltip__wrp')) {
          const valEl = wrap.querySelector(a.metricValue || '.weui-desktop-mass-media__data')
          const tipEl = wrap.querySelector(a.metricLabel || '.weui-desktop-tooltip')
          if (!valEl) continue
          const label = (tipEl?.textContent || valEl.className || '').trim()
          const num = parseMetricNumber(valEl.textContent)
          if (num == null) continue
          if (label.includes('阅读') || label.includes('view')) metrics.views = num
          else if (label.includes('赞') || label.includes('like')) metrics.likes = num
          else if (label.includes('分享') || label.includes('转发') || label.includes('share')) metrics.shares = num
          else if (label.includes('在看') || label.includes('推荐')) metrics.recommends = num
          else if (label.includes('留言') || label.includes('评论') || label.includes('comment')) metrics.comments = num
          else if (label.includes('划线')) metrics.underlines = num
          else if (label.includes('转载')) metrics.reprints = num
          else if (label.includes('收藏')) metrics.collects = num
        }

        return {
          platform: 'wechat',
          id: articleId,
          url: href,
          title,
          publishTime,
          duration: null,
          coverUrl: '',
          auditStatus: 'published',
          metrics,
        }
      })
      .filter(Boolean)

    return {
      ok: true,
      platform: 'wechat',
      source: 'appmsgpublish',
      sourceUrl: pageAddress(),
      scrapedAt: new Date().toISOString(),
      items,
    }
  }

  // 登录的是哪个号：Studio 用它核对绑定，免得把别的号的数据记进来。读不到返回 null，由你在 Studio 里确认。
  async function readIdentity(platform) {
    const getJson = async (url) => (await fetch(url, { credentials: 'include' })).json().catch(() => ({}))
    const text = (sel) => document.querySelector(sel)?.textContent?.trim() || ''
    try {
      if (platform === 'xhs') {
        const [info, home] = await Promise.all([
          getJson('/api/galaxy/user/info'),
          getJson('/api/galaxy/creator/home/personal_info'),
        ])
        const u = info.data || {}
        const h = home.data || {}
        const id = u.userId || h.red_num || u.redId
        return id ? { id, name: u.userName || h.name, handle: u.redId || h.red_num, avatarUrl: u.userAvatar || h.avatar, followers: h.fans_count } : null
      }
      if (platform === 'douyin') {
        const u = (await getJson('/web/api/media/user/info/')).user || {}
        const id = u.uid || u.sec_uid
        return id ? { id: String(id), name: u.nickname, handle: u.unique_id || u.short_id, avatarUrl: u.avatar_thumb?.url_list?.[0], followers: u.follower_count } : null
      }
      if (platform === 'bilibili') {
        const u = (await getJson('https://api.bilibili.com/x/web-interface/nav')).data || {}
        if (!u.mid) return null
        const stat = (await getJson(`https://api.bilibili.com/x/relation/stat?vmid=${u.mid}`)).data || {}
        return { id: String(u.mid), name: u.uname, handle: String(u.mid), avatarUrl: u.face, followers: stat.follower }
      }
      if (platform === 'wechat') {
        const scripts = [...document.scripts].map((s) => s.textContent).join('\n')
        const id = scripts.match(/user_name\s*[:=]\s*["'](gh_\w+)["']/)?.[1]
        const name = scripts.match(/nick_name\s*[:=]\s*["']([^"']+)["']/)?.[1] || text('.weui-desktop_name, .weui-desktop-account__nickname, .acount_box-nickname')
        return id || name ? { id: id || name, name } : null
      }
      if (platform === 'instagram' || platform === 'x') {
        const handle = window.location.pathname.split('/').filter(Boolean)[0]
        if (!handle) return null
        const header = document.querySelector(platform === 'instagram' ? 'header' : '[data-testid="primaryColumn"]')?.innerText || ''
        const m = header.match(/([\d.,]+\s*[KMkm万]?)\s*(?:followers|粉丝|关注者)/i)
        const name = platform === 'x' ? text('[data-testid="UserName"] span') : ''
        return { id: handle.toLowerCase(), name: name || handle, handle, followers: m ? parseMetricNumber(m[1].replace(/m$/, 'M')) : null }
      }
      if (platform === 'youtube') {
        const id = resolveYoutubeChannelId()
        return id ? { id, name: text('#entity-name') || id } : null
      }
    } catch {
      // 读不到就交给你确认
    }
    return null
  }

  async function runAnalyticsScrape(task, selectors) {
    analyticsCancelled = false
    const platform = task.platform || 'xhs'
    const platformName = task.platformName || platform
    const mode = task.mode || 'list' // 'list' | 'xhs_detail' | 'resolve_profile' | 'resolve_channel'
    const limit = Math.max(1, Math.min(80, Number(task.limit) || 40))
    const hudTitle = `Ooomni · ${platformName}数据同步`

    if (isLoginRequired(selectors)) {
      updateHud({
        title: hudTitle,
        status: 'warn',
        message: `检测到${platformName}未登录，已停止读取。`,
        safeNote: '只读模式：不采集密码或 Cookie，请登录后重新点「更新数据」。',
      })
      return { ok: false, code: 'login_required', error: `${platformName}未登录` }
    }

    if (isCaptchaRequired(selectors)) {
      updateHud({
        title: hudTitle,
        status: 'warn',
        message: `检测到${platformName}安全验证/验证码，已立即停止。`,
        safeNote: '插件绝不绕过验证码，请手动验证后重新点「更新数据」。',
      })
      return { ok: false, code: 'captcha_required', error: `${platformName}触发验证码，请手动验证后重试` }
    }

    if (mode === 'resolve_profile') {
      const profileHref = platform === 'instagram' ? resolveInstagramProfileHref() : resolveXProfileHref()
      if (!profileHref) {
        return { ok: false, code: 'profile_not_found', error: `未定位到${platformName}当前登录账号主页链接` }
      }
      return { ok: true, profileHref }
    }

    if (mode === 'resolve_channel') {
      const channelId = resolveYoutubeChannelId()
      if (!channelId) {
        return { ok: false, code: 'channel_not_found', error: '未定位到 YouTube Studio 频道 ID' }
      }
      return { ok: true, channelId }
    }

    if (mode === 'resolve_wechat_token') {
      const token = resolveWechatToken()
      if (!token) {
        return { ok: false, code: 'login_required', error: '微信公众号未登录或未获取到会话 token' }
      }
      return { ok: true, token }
    }

    updateHud({
      title: hudTitle,
      status: 'working',
      message: mode === 'xhs_detail' ? '正在读取小红书笔记详细数据（曝光/涨粉/点击率）…' : `正在只读${platformName}最近 ${limit} 条作品数据…`,
      safeNote: '只读模式：仅读取页面显示的数字，不修改任何内容。',
    })

    try {
      let result
      if (platform === 'xhs' && mode === 'xhs_detail') {
        result = await scrapeXhsDataAnalysis(selectors, limit)
      } else if (platform === 'xhs') {
        result = await scrapeXhsNoteManager(selectors, limit)
      } else if (platform === 'douyin') {
        result = await scrapeDouyinContentManage(selectors, limit)
      } else if (platform === 'instagram') {
        result = await scrapeInstagramProfile(selectors, limit)
      } else if (platform === 'youtube') {
        result = await scrapeYoutubeContentList(selectors, limit)
      } else if (platform === 'x') {
        result = await scrapeXProfile(selectors, limit)
      } else if (platform === 'bilibili') {
        result = await scrapeBilibiliArticleManager(selectors, limit)
      } else if (platform === 'wechat') {
        result = await scrapeWechatPublishList(selectors, limit)
      } else {
        throw new Error(`暂不支持该平台：${platform}`)
      }
      if (mode === 'list') result.account = await readIdentity(platform)

      updateHud({
        title: hudTitle,
        status: 'ok',
        message: `已读取 ${result.items.length} 条${platformName}作品数据。`,
        safeNote: '只读同步完成，即将写回本地 Ooomni。',
      })
      return result
    } catch (err) {
      const msg = String(err?.message || err)
      updateHud({
        title: hudTitle,
        status: 'warn',
        message: `读取中断：${msg}`,
      })
      return { ok: false, code: 'scrape_error', error: msg }
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'CREATOR_RUN_PUBLISH_TASK') {
      sendResponse({ ok: true })
      runPublishTask(message.task, message.selectors)
      return false
    }

    if (message?.type === 'CREATOR_CREATE_DOUYIN_COLLECTION') {
      createDouyinCollectionOnPage(message.payload || {}, message.selectors || {})
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }))
      return true
    }

    if (message?.type === 'CREATOR_SCRAPE_ANALYTICS') {
      runAnalyticsScrape(message.task || {}, message.selectors || {})
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, code: 'scrape_error', error: String(err?.message || err) }))
      return true
    }

    if (message?.type === 'CREATOR_CANCEL_ANALYTICS') {
      analyticsCancelled = true
      sendResponse({ ok: true })
      return false
    }

    if (message?.type === 'CREATOR_CANCEL_TASK') {
      cancelled = true
      if (activePort) {
        try {
          activePort.disconnect()
        } catch {
          // ignore
        }
        activePort = null
      }
      updateHud({ status: 'warn', message: '已取消当前发布任务。' })
      sendResponse({ ok: true })
      return false
    }

    if (message?.type === 'CREATOR_CLEAR_OPFS') {
      clearOpfsStaging()
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }))
      return true
    }

    return false
  })
})()
