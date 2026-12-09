import { useEffect, useState } from 'react'
import { getImageDataURL } from '@renderer/utils/ipc'

// Icons being downloaded, so that the groups refreshing meanwhile does not start them again
const pending = new Set<string>()

// A group icon is inline SVG or a link. A link is downloaded by the main process, through the
// core's proxy, and kept in localStorage under its URL, which every window of the app shares
export function groupIconSrc(icon: string): string {
  // Unescaped, the first `#` of a colour ended the data URL and cut the picture short
  if (icon.startsWith('<svg')) return `data:image/svg+xml;utf8,${encodeURIComponent(icon)}`
  return localStorage.getItem(icon) || icon
}

// Downloads the icons not cached yet; the number it returns changes each time one comes in
export function useGroupIconCache(groups: ControllerMixedGroup[]): number {
  const [loaded, setLoaded] = useState(0)
  useEffect(() => {
    groups.forEach(({ icon }) => {
      if (!icon?.startsWith('http') || localStorage.getItem(icon) || pending.has(icon)) return
      pending.add(icon)
      getImageDataURL(icon)
        .then((dataURL) => {
          localStorage.setItem(icon, dataURL)
          setLoaded((c) => c + 1)
        })
        .catch(() => {
          // the link itself is shown instead
        })
        .finally(() => pending.delete(icon))
    })
  }, [groups])
  return loaded
}
