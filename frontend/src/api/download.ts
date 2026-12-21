/**
 * Hands a downloaded file to the browser as a file to save. The temporary URL is released a moment
 * later, not right after the click: releasing it immediately can cancel the download in some
 * browsers (Firefox, Safari).
 */
export function saveFile(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
