import { useCallback, useRef, useState } from 'react'

// How wide a scroller's scrollbar is, kept up to date as it appears or goes. The «everything
// else» row sits under the rules list, outside its scroller, and moves its right edge in by
// this much, so its columns line up with the rows above in any browser and on any system:
// the app's styled scrollbars take 8px on every platform, an overlay one takes none.
export const useScrollbarWidth = (): [(el: HTMLElement | null) => void, number] => {
  const [width, setWidth] = useState(0)
  const observerRef = useRef<ResizeObserver | null>(null)
  const attach = useCallback((el: HTMLElement | null) => {
    observerRef.current?.disconnect()
    observerRef.current = null
    if (!el) {
      setWidth(0)
      return
    }
    const measure = (): void => setWidth(el.offsetWidth - el.clientWidth)
    measure()
    // The content box narrows when a scrollbar appears.
    observerRef.current = new ResizeObserver(measure)
    observerRef.current.observe(el)
  }, [])
  return [attach, width]
}
