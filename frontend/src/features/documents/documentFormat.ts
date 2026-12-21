import { MAX_UPLOAD_BYTES } from './documentApi'

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  if (bytes < 1024 * 1024) {
    return `${Math.round(bytes / 1024)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** "p. 3" or "pp. 3–4"; empty when the passage has no page information. */
export function pageLabel(from: number | null, to: number | null): string {
  if (from === null) {
    return ''
  }
  return to === null || to === from ? `p. ${from}` : `pp. ${from}–${to}`
}

/** Why a file cannot be uploaded, or undefined when it can. The backend checks again. */
export function uploadProblem(file: File): string | undefined {
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
  if (!isPdf) {
    return 'Only PDF files can be uploaded.'
  }
  if (file.size === 0) {
    return 'This file is empty.'
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `This file is larger than ${formatBytes(MAX_UPLOAD_BYTES)}.`
  }
  return undefined
}
