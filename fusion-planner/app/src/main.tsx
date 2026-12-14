import React from 'react'
import ReactDOM from 'react-dom/client'
import { App } from './app'
import { reportToFusion } from './backend/diagnostics'
import { listenForDevClicks, listenForSnapshots } from './backend/snapshot'
import { UnitsProvider } from './quoting/common/units-context'
import './styles/index.css'

reportToFusion()
listenForSnapshots()
listenForDevClicks()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* The reader's display units, which the ported readouts (hole sizes, threads) read. */}
    <UnitsProvider>
      <App />
    </UnitsProvider>
  </React.StrictMode>,
)
