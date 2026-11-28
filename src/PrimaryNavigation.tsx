import { useState } from 'react'

export type View = 'journal' | 'timeline' | 'search' | 'unsorted' | 'people' | 'places' | 'tags' | 'eras' | 'media' | 'map' | 'data'

const primary: Array<[View, string]> = [
  ['journal', 'Journal'], ['timeline', 'Timeline'], ['search', 'Search'],
]
const more: Array<[View, string]> = [
  ['unsorted', 'Unsorted Memories'], ['people', 'People'], ['places', 'Places'],
  ['tags', 'Tags'], ['eras', 'Life Eras'], ['media', 'Media Library'],
  ['map', 'Life Map'], ['data', 'Backup & Restore'],
]

export function PrimaryNavigation({ currentView, onViewChange, onCapture }: {
  currentView: View
  onViewChange: (view: View) => void
  onCapture?: () => void
}) {
  const [moreOpen, setMoreOpen] = useState(false)
  function changeView(view: View) {
    setMoreOpen(false)
    onViewChange(view)
  }
  function viewButton([id, label]: [View, string]) {
    return <button key={id} aria-current={currentView === id ? 'page' : undefined}
      className={currentView === id ? 'active' : ''} onClick={() => changeView(id)}>{label}</button>
  }
  return (
    <nav className="nav" aria-label="Life Line">
      <div className="nav-primary">{primary.map(viewButton)}</div>
      {onCapture && <button className="primary nav-capture" onClick={() => {setMoreOpen(false);onCapture()}}>+ Memory</button>}
      <button className="nav-more" aria-expanded={moreOpen} aria-controls="nav-secondary"
        onClick={() => setMoreOpen(value => !value)}>More</button>
      <div className="nav-secondary" id="nav-secondary" data-open={moreOpen}
        onKeyDown={event => {if (event.key === 'Escape') {setMoreOpen(false);event.currentTarget.parentElement?.querySelector<HTMLButtonElement>('.nav-more')?.focus()}}}>
        {more.map(viewButton)}
      </div>
    </nav>
  )
}
