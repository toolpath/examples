import { createToolpathClient } from '@toolpath/api'
import type { Units } from '@toolpath/tool-matching/format'
import { Button, Toggle } from '@toolpath/ui'
import { StrictMode, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyzePart, type Part } from './part'
import { PartView } from './part-view'
import { readToolLibrary, type Library } from './tool-library'
import './style.css'

// The dev server forwards `/v1` to the Toolpath API (see `vite.config.ts`).
const client = createToolpathClient({
  apiKey: import.meta.env.VITE_TOOLPATH_API_KEY,
  baseUrl: window.location.origin,
})

const App = () => {
  const [part, setPart] = useState<Part | null>(null)
  const [library, setLibrary] = useState<Library | null>(null)
  const [units, setUnits] = useState<Units>('mm')
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const uploadPart = async (file: File) => {
    setError(null)
    try {
      setPart(await analyzePart(client, file, setStatus))
    } catch (e) {
      setError(`Could not analyze ${file.name}: ${String(e)}`)
    } finally {
      setStatus(null)
    }
  }

  const uploadLibrary = async (file: File) => {
    setError(null)
    try {
      setLibrary(await readToolLibrary(file))
    } catch (e) {
      setError(`Could not read ${file.name}: ${String(e)}`)
    }
  }

  return (
    <main className="flex h-full font-body text-sm text-gray-800">
      <nav className="flex w-64 shrink-0 flex-col gap-6 border-r border-gray-100 bg-gray-50 p-4">
        <h1 className="m-0 text-sm font-semibold">Tool matching</h1>

        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-xs font-semibold text-gray-400">Part</h2>
          {part ? <p className="m-0 truncate">{part.name}</p> : null}
          <UploadButton
            accept=".step,.stp,.x_t,.x_b,.sldprt,.ipt,.prt,.igs,.iges"
            busy={status !== null}
            onFile={uploadPart}
          >
            {status ? `${status}…` : part ? 'Upload a different part' : 'Upload part'}
          </UploadButton>
        </section>

        <section className="flex flex-col gap-2">
          <h2 className="m-0 text-xs font-semibold text-gray-400">Tool library</h2>
          {library ? (
            <p className="m-0 truncate">
              {library.name}{' '}
              <span className="text-xs text-gray-400">({library.toolCount} tools)</span>
            </p>
          ) : null}
          <UploadButton accept=".json" onFile={uploadLibrary}>
            {library ? 'Upload a different library' : 'Upload tool library'}
          </UploadButton>
        </section>

        {error ? <p className="m-0 text-xs break-words text-danger">{error}</p> : null}

        <Toggle
          className="mt-auto self-start"
          value={units}
          onValueChange={(value) => setUnits(value as Units)}
          aria-label="Units"
        >
          <Toggle.Item value="mm">mm</Toggle.Item>
          <Toggle.Item value="in">in</Toggle.Item>
        </Toggle>
      </nav>

      {part ? (
        // Keyed by the part, so a new part starts with nothing picked.
        <PartView key={part.report.partId} part={part} library={library} units={units} />
      ) : (
        <p className="m-auto text-gray-400">Upload a part and a tool library to begin.</p>
      )}
    </main>
  )
}

/** A button that opens a file picker. */
const UploadButton = ({
  accept,
  busy = false,
  onFile,
  children,
}: {
  accept: string
  busy?: boolean
  onFile: (file: File) => void
  children: string
}) => {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <Button variant="success" full disabled={busy} onClick={() => input.current?.click()}>
        {children}
      </Button>
      <input
        ref={input}
        type="file"
        accept={accept}
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = '' // So the same file can be picked again.
          if (file) onFile(file)
        }}
      />
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
