// Dev aid: Python asks (push `snapshot`), the palette answers with its 3D view as a PNG and a text
// outline of the page (`snapshot_result`), which Python writes beside palette.log. The Fusion MCP
// screenshots only Fusion's canvas, never a palette, so this is how a session sees the UI.

import { useThree } from '@react-three/fiber'
import { useEffect } from 'react'
import { sendToFusion } from '../api/fusion-bridge'
import { onPush } from './backend'

let capture: (() => string) | null = null

/** Mount inside the viewer: lets a snapshot render the scene and read it in one task. */
export const SnapshotHook = () => {
  const { gl, scene, camera } = useThree()
  useEffect(() => {
    capture = () => {
      gl.render(scene, camera)
      return gl.domElement.toDataURL('image/png')
    }
    return () => {
      capture = null
    }
  }, [gl, scene, camera])
  return null
}

/** The page as text: headings, buttons, row labels — enough to check what is shown. */
function outline(): string {
  const text = document.body.innerText.replace(/\n{3,}/g, '\n\n')
  return text.length > 6000 ? `${text.slice(0, 6000)}…` : text
}

export function listenForSnapshots(): void {
  onPush('snapshot', () => {
    let png: string | null = null
    try {
      png = capture ? capture() : null
    } catch (e) {
      png = null
      void sendToFusion('log', { level: 'error', message: `snapshot: ${String(e)}` })
    }
    void sendToFusion('snapshot_result', {
      png: png ? png.replace(/^data:image\/png;base64,/, '') : null,
      text: outline(),
      size: `${window.innerWidth}x${window.innerHeight}`,
    })
  })
}

/**
 * Dev aid beside the snapshot: Python asks (push `dev_click` with a button's label) and the palette
 * clicks the first enabled button reading exactly that, then says what it did in palette.log.
 */
export function listenForDevClicks(): void {
  onPush('dev_click', (data) => {
    const label = (data as { label?: string } | null)?.label ?? ''
    const button = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === label && !b.disabled,
    )
    button?.click()
    void sendToFusion('log', {
      level: 'info',
      message: `dev_click ${JSON.stringify(label)}: ${button ? 'clicked' : 'no enabled button'}`,
    })
  })
}
