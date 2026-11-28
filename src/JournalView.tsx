import { dateLabel } from './date'
import type { Archive, Entry, Media } from './types'
import { useMediaUrl } from './useMediaUrl'

export function JournalView({ archive, onCapture, onOpenMemory }: {
  archive: Archive
  onCapture: () => void
  onOpenMemory: (entry: Entry) => void
}) {
  const recent = [...archive.entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 20)
  const mediaById = new Map(archive.media?.map(item => [item.id, item]))
  return <section className="journal">
    <h2>Journal</h2>
    {!recent.length
      ? <div className="journal-empty">
        <p>Your memories will appear here.</p>
        <button className="primary" onClick={onCapture}>Write your first memory</button>
      </div>
      : <div className="journal-list">{recent.map(entry => {
        const photo = entry.mediaIds.map(id => mediaById.get(id)).find(item => item?.mediaType === 'image')
        return <button className="journal-card" key={entry.id} onClick={() => onOpenMemory(entry)}>
          <span>
            <small>{dateLabel(entry.eventDate)}</small>
            <strong>{entry.title}</strong>
            {entry.body && <span className="journal-excerpt">{entry.body}</span>}
          </span>
          {photo && <JournalPhoto media={photo}/>}
        </button>
      })}</div>}
  </section>
}

function JournalPhoto({ media }: { media: Media }) {
  const {url} = useMediaUrl(media, 'thumbnail')
  return url ? <img src={url} loading="lazy" alt=""/> : null
}
