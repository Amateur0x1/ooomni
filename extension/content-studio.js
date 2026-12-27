(() => {
  const SOURCE_PAGE = 'omni-studio-page'
  const SOURCE_EXT = 'omni-studio-extension'
  const VERSION = chrome.runtime.getManifest().version

  function postToPage(type, payload = {}) {
    window.postMessage({ source: SOURCE_EXT, type, version: VERSION, payload }, window.location.origin)
  }

  function sendToBg(message, onResponse) {
    if (!chrome.runtime?.id) {
      window.removeEventListener('message', onPageMessage)
      return
    }
    try {
      chrome.runtime.sendMessage(message, (resp) => {
        if (!chrome.runtime?.id) {
          window.removeEventListener('message', onPageMessage)
          return
        }
        onResponse(resp, chrome.runtime.lastError?.message || null)
      })
    } catch {
      window.removeEventListener('message', onPageMessage)
    }
  }

  // Announce presence so Ooomni UI immediately knows the extension is installed
  postToPage('OMNI_XHS_READY', { version: VERSION })

  function onPageMessage(event) {
    if (event.source !== window || event.origin !== window.location.origin) return
    const msg = event.data
    if (!msg || msg.source !== SOURCE_PAGE) return

    if (!chrome.runtime?.id) {
      window.removeEventListener('message', onPageMessage)
      return
    }

    const { type, requestId, payload } = msg

    if (type === 'OMNI_XHS_PING') {
      sendToBg({ type: 'GET_STATUS' }, (resp, err) => {
        if (err) {
          postToPage('OMNI_XHS_PONG', { requestId, ok: false, error: err })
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
      sendToBg({ type: 'START_PUBLISH', payload }, (resp, err) => {
        if (err) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: err })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_RESUME') {
      sendToBg({ type: 'RESUME_AFTER_LOGIN' }, (resp, err) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(err ? { ok: false, error: err } : resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_CANCEL') {
      sendToBg({ type: 'CANCEL_TASK' }, (resp, err) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(err ? { ok: false, error: err } : resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_XHS_CLEAR_OPFS') {
      sendToBg({ type: 'CLEAR_OPFS' }, (resp, err) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(err ? { ok: false, error: err } : resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_SYNC') {
      sendToBg({ type: 'START_ANALYTICS_SYNC', payload }, (resp, err) => {
        if (err) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: err })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_POST_SYNC') {
      sendToBg({ type: 'START_POST_SYNC', payload }, (resp, err) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(err ? { ok: false, error: err } : resp || { ok: false, error: '插件太旧，请刷新插件' }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_STATUS') {
      sendToBg({ type: 'GET_ANALYTICS_STATUS' }, (resp, err) => {
        if (err) {
          postToPage('OMNI_XHS_ACK', { requestId, ok: false, error: err })
          return
        }
        postToPage('OMNI_XHS_ACK', { requestId, ...(resp || { ok: true }) })
      })
      return
    }

    if (type === 'OMNI_ANALYTICS_CANCEL') {
      sendToBg({ type: 'CANCEL_ANALYTICS_SYNC' }, (resp, err) => {
        postToPage('OMNI_XHS_ACK', { requestId, ...(err ? { ok: false, error: err } : resp || { ok: true }) })
      })
    }
  }

  window.addEventListener('message', onPageMessage)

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
