import { useEffect, useState } from 'react'

// How wide a scroller's scrollbar is, kept up to date as it appears or goes. The «everything
// else» row sits under the rules list, outside its scroller, and moves its right edge in by
// this much, so its columns line up with the rows above in any browser and on any system:
// the app's styled scrollbars take 8px on every platform, an overlay one takes none.
export const useScrollbarWidth = (): [(el: HTMLElement | null) => void, number] => {
  const [el, setEl] = useState<HTMLElement | null>(null)
  const [width, setWidth] = useState(0)

  useEffect(() => {
    if (!el) return
    const measure = (): void => setWidth(el.offsetWidth - el.clientWidth)
    measure()
    // the content box narrows when the scrollbar appears, which is a resize
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [el])

  // no scroller (the list is empty): nothing to line up with
  return [setEl, el ? width : 0]
}
