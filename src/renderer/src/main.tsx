import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadState } from './lib/state'
import './styles.css'

void loadState().then(() => {
  createRoot(document.getElementById('root')!).render(<App />)
})
