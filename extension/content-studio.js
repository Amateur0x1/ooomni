(() => {
  const SOURCE_PAGE = 'omni-studio-page'
  const SOURCE_EXT = 'omni-studio-extension'
  const VERSION = chrome.runtime.getManifest().version

  function postToPage(type, payload = {}) {
    window.postMessage({ source: SOURCE_EXT, type, version: VERSION, payload }, window.location.origin)
  }

  // Announce presence so Ooomni UI immediately knows the extension is installed
  postToPage('OMNI_XHS_READY', { version: VERSION })

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return
    const msg = event.data
    if (!msg || msg.source !== SOURCE_PAGE) return

    const { type, requestId, payload } = msg

    if (type === 'OMNI_XHS_PING') {
      chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (resp) => {
        if (chrome.runtime.lastError) {
          postToPage('OMNI_XHS_PONG', { requestId, ok: false, error: chrome.runtime.lastError.message })
          return
        }
        postToPage('OMNI_XHS_PONG', {
          requestId,
          ok: true,
          version: VERSION,
          task: resp?.task || null,
        })
      })
      return
    }

    if (type === 'OMNI_XHS_START_PUBLISH') {
      chrome.runtime.sendMessage({ type: 'START_PUBLISH', payload }, (resp) => {
        if (chrome.runtime.lastError) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: chrome.runtime.lastError.message })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_RESUME') {
      chrome.runtime.sendMessage({ type: 'RESUME_AFTER_LOGIN' }, (resp) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_CANCEL') {
      chrome.runtime.sendMessage({ type: 'CANCEL_TASK' }, (resp) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_CLEAR_OPFS') {
      chrome.runtime.sendMessage({ type: 'CLEAR_OPFS' }, (resp) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_SYNC') {
      chrome.runtime.sendMessage({ type: 'START_ANALYTICS_SYNC', payload }, (resp) => {
        if (chrome.runtime.lastError) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: chrome.runtime.lastError.message })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_POST_SYNC') {
      chrome.runtime.sendMessage({ type: 'START_POST_SYNC', payload }, (resp) => {
        const failed = chrome.runtime.lastError?.message
        postToPage('OMNI_XHS_ACK', { requestId, ...(failed ? { ok: false, error: failed } : resp || { ok: false, error: '插件太旧，请刷新插件' }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_STATUS') {
      chrome.runtime.sendMessage({ type: 'GET_ANALYTICS_STATUS' }, (resp) => {
        if (chrome.runtime.lastError) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: chrome.runtime.lastError.message })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_CANCEL') {
      chrome.runtime.sendMessage({ type: 'CANCEL_ANALYTICS_SYNC' }, (resp) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
    }
  })

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'TASK_STATUS_UPDATE') {
      postToPage('OMNI_XHS_STATUS', message.task)
    }
    if (message?.type === 'ANALYTICS_STATUS_UPDATE') {
      postToPage('OMNI_ANALYTICS_STATUS_UPDATE', message.task)
    }
    if (message?.type === 'ANALYTICS_RESULT') {
      postToPage('OMNI_ANALYTICS_RESULT', message.result)
    }
  })
})()
