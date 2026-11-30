import type { MainToUi, UiToMain } from './shared/messages'
import { scan } from './figma/scanner'
import { runProbe } from './figma/probe'
import { selectNodes } from './figma/navigate'
import { applyColors } from './figma/applyColors'
import { applyTexts } from './figma/applyTexts'
import { createGuide } from './figma/guide'
import { deleteUnused, findUnused } from './figma/unused'

figma.showUI(__html__, { width: 420, height: 560, themeColors: true })

const send = (m: MainToUi) => figma.ui.postMessage(m)
let cancelled = false

figma.ui.onmessage = async (msg: UiToMain) => {
  switch (msg.type) {
    case 'scan':
      cancelled = false
      try {
        const result = await scan(msg.scope, {
          onProgress: (done, total) => send({ type: 'progress', done, total }),
          isCancelled: () => cancelled,
        })
        send({ type: 'scan-result', result })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'probe':
      send({ type: 'probe-result', checks: await runProbe() })
      break
    case 'apply-colors':
      try {
        const report = await applyColors(msg.items, msg.collection, (done, total) => send({ type: 'apply-progress', done, total }))
        send({ type: 'apply-result', report })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'apply-texts':
      try {
        const report = await applyTexts(msg.items, (done, total) => send({ type: 'apply-progress', done, total }))
        send({ type: 'apply-result', report })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'create-guide':
      try {
        send({ type: 'guide-result', report: await createGuide() })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'find-unused':
      try {
        send({ type: 'unused-result', report: await findUnused() })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'delete-unused':
      try {
        send({ type: 'delete-result', report: await deleteUnused(msg.items) })
      } catch (e) {
        send({ type: 'error', message: e instanceof Error ? e.message : String(e) })
      }
      break
    case 'select':
      await selectNodes(msg.nodeIds)
      break
    case 'cancel-scan':
      cancelled = true
      break
    case 'close':
      figma.closePlugin()
      break
  }
}
