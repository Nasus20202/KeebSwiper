import { invoke, isTauri } from '@tauri-apps/api/core'
import { ExternalLink as LinkIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

export function ExternalLink({ href, children }: { href: string; children: ReactNode }) {
  const [failed, setFailed] = useState(false)
  return (
    <>
      <a
        className="text-link"
        href={href}
        target="_blank"
        rel="noreferrer"
        onClick={(event) => {
          if (!isTauri()) return
          event.preventDefault()
          setFailed(false)
          void invoke('open_external', { url: href }).catch(() => setFailed(true))
        }}
      >
        {children} <LinkIcon size={14} />
      </a>
      {failed && <small role="alert">Could not open this link.</small>}
    </>
  )
}
