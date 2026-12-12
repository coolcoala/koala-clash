import { Button } from '@renderer/components/ui/button'
import { platform } from '@renderer/utils/init'
import WindowControls from '@renderer/components/window-controls'
import type React from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { cn } from '@renderer/lib/utils'

const sidebarPaths = new Set([
  '/home',
  '/profiles',
  '/proxies',
  '/connections',
  '/rules',
  '/logs',
  '/settings'
])
const isMac = platform === 'darwin'

interface Props {
  ref?: React.Ref<HTMLDivElement>
  title?: React.ReactNode
  header?: React.ReactNode
  children?: React.ReactNode
  contentClassName?: string
  showBackButton?: boolean
}

function BasePage(props: Props): React.JSX.Element {
  const location = useLocation()
  const navigate = useNavigate()
  // a settings section (/settings/core) is still the top-level settings page
  const isSubPage =
    !sidebarPaths.has(location.pathname) && !location.pathname.startsWith('/settings/')

  return (
    <div ref={props.ref} className="w-full h-full">
      <div className="sticky top-0 z-40 h-14.25 w-full">
        <div className="app-drag px-2 pt-3 pb-2 flex justify-between h-14.25">
          <div className="title h-full text-lg leading-8 flex items-center gap-1">
            {(isSubPage || props.showBackButton) && (
              <Button
                size="icon-sm"
                variant="ghost"
                className="app-nodrag"
                onClick={() => navigate(-1)}
              >
                <ChevronLeft className="size-5" />
              </Button>
            )}
            {props.title}
          </div>
          <div className="header flex gap-1 h-full items-center">
            {props.header}
            {!isMac && <WindowControls />}
          </div>
        </div>
      </div>
      <div
        className={cn(
          'content h-[calc(100vh-57px)] overflow-y-auto custom-scrollbar',
          props.contentClassName
        )}
      >
        {props.children}
      </div>
    </div>
  )
}

export default BasePage
