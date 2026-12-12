import { Avatar, AvatarImage } from '@renderer/components/ui/avatar'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import { Card, CardContent } from '@renderer/components/ui/card'
import { Spinner } from '@renderer/components/ui/spinner'
import BasePage from '@renderer/components/base/base-page'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { mihomoChangeProxy, mihomoCloseAllConnections, mihomoProxyDelay } from '@renderer/utils/ipc'
import { useEffect, useMemo, useRef, useState, useCallback, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'
import { GroupedVirtuoso, GroupedVirtuosoHandle } from 'react-virtuoso'
import ProxyItem from '@renderer/components/proxies/proxy-item'
import ProxySettingModal from '@renderer/components/proxies/proxy-setting-modal'
import { useGroups } from '@renderer/hooks/use-groups'
import { groupIconSrc, useGroupIconCache } from '@renderer/hooks/use-group-icons'
import { useDelayResults } from '@renderer/hooks/use-delay-results'
import { getProviderName, testProxiesDelay } from '@renderer/utils/delay-test'
import CollapseInput from '@renderer/components/base/collapse-input'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { cn } from '@renderer/lib/utils'
import { useProfileConfig } from '@renderer/hooks/use-profile-config'
import { resolvePingDisplay } from '@renderer/utils/ping-display'
import { useTranslation } from 'react-i18next'
import { groupTypeColor, groupTypeIcon } from '@renderer/components/proxies/group-type'
import {
  ChevronDown,
  ChevronsDownUp,
  ChevronsUpDown,
  Gauge,
  LocateFixed,
  SlidersHorizontal,
  Zap
} from 'lucide-react'

function getColumns(): number {
  if (window.matchMedia('(min-width: 1536px)').matches) return 5
  if (window.matchMedia('(min-width: 1280px)').matches) return 4
  if (window.matchMedia('(min-width: 1024px)').matches) return 3
  return 2
}

function subscribeToResize(notify: () => void): () => void {
  window.addEventListener('resize', notify)
  return () => window.removeEventListener('resize', notify)
}

const Proxies: React.FC = () => {
  const { t } = useTranslation()
  const location = useLocation()
  const fromHome = (location.state as { fromHome?: boolean })?.fromHome ?? false
  const { groups = [], mutate } = useGroups()
  const { appConfig } = useAppConfig()
  const {
    proxyDisplayOrder = 'default',
    autoCloseConnection = true,
    expandProxyGroups = false
  } = appConfig || {}
  const { profileConfig } = useProfileConfig()
  const pingDisplay = resolvePingDisplay(appConfig, profileConfig)
  const cols = useSyncExternalStore(subscribeToResize, getColumns)
  const [isOpen, setIsOpen] = useState<boolean[]>([])
  const [delaying, setDelaying] = useState<boolean[]>([])
  const [searchValue, setSearchValue] = useState<string[]>([])
  const iconLoadTick = useGroupIconCache(groups)
  const [delayingProxies, setDelayingProxies] = useState<ReadonlySet<string>>(() => new Set())
  const prevGroupsLengthRef = useRef(0)
  const [isSettingModalOpen, setIsSettingModalOpen] = useState(false)
  const virtuosoRef = useRef<GroupedVirtuosoHandle>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const hasScrolledRef = useRef(false)
  const groupsRef = useRef(groups)
  const allProxiesRef = useRef<(ControllerProxiesDetail | ControllerGroupDetail)[][]>([])
  const groupCountsRef = useRef<number[]>([])
  const recentlyOpenedRef = useRef<Set<number>>(new Set())
  useEffect(() => {
    if (groups.length !== prevGroupsLengthRef.current) {
      prevGroupsLengthRef.current = groups.length
      setIsOpen((prev) => {
        if (prev.length === groups.length) return prev
        const next = Array(groups.length).fill(expandProxyGroups)
        prev.forEach((v, i) => { if (i < next.length) next[i] = v })
        return next
      })
      setDelaying((prev) => {
        if (prev.length === groups.length) return prev
        const next = Array(groups.length).fill(false)
        prev.forEach((v, i) => { if (i < next.length) next[i] = v })
        return next
      })
      setSearchValue((prev) => {
        if (prev.length === groups.length) return prev
        const next = Array(groups.length).fill('')
        prev.forEach((v, i) => { if (i < next.length) next[i] = v })
        return next
      })
    }
  }, [groups.length, expandProxyGroups])

  // Re-apply to every group when the setting itself flips (e.g. a subscription sent the
  // `expand-proxy-groups` header while this page is already open).
  const prevExpandProxyGroupsRef = useRef(expandProxyGroups)
  useEffect(() => {
    if (prevExpandProxyGroupsRef.current === expandProxyGroups) return
    prevExpandProxyGroupsRef.current = expandProxyGroups
    setIsOpen((prev) => prev.map(() => expandProxyGroups))
  }, [expandProxyGroups])

  const { groupCounts, allProxies } = useMemo(() => {
    const groupCounts: number[] = []
    const allProxies: (ControllerProxiesDetail | ControllerGroupDetail)[][] = []
    groups.forEach((group, index) => {
      if (isOpen[index]) {
        let groupProxies = group.all.filter(
          (proxy) => proxy && includesIgnoreCase(proxy.name, searchValue[index])
        )
        const count = Math.floor(groupProxies.length / cols)
        groupCounts.push(groupProxies.length % cols === 0 ? count : count + 1)
        if (proxyDisplayOrder === 'delay') {
          groupProxies = groupProxies.sort((a, b) => {
            if (a.history.length === 0) return -1
            if (b.history.length === 0) return 1
            if (a.history[a.history.length - 1].delay === 0) return 1
            if (b.history[b.history.length - 1].delay === 0) return -1
            return a.history[a.history.length - 1].delay - b.history[b.history.length - 1].delay
          })
        }
        if (proxyDisplayOrder === 'name') {
          groupProxies = groupProxies.sort((a, b) => a.name.localeCompare(b.name))
        }
        allProxies.push(groupProxies)
      } else {
        groupCounts.push(0)
        allProxies.push([])
      }
    })
    return { groupCounts, allProxies }
  }, [groups, isOpen, proxyDisplayOrder, cols, searchValue])

  groupsRef.current = groups
  allProxiesRef.current = allProxies
  groupCountsRef.current = groupCounts

  const allExpanded = useMemo(() => {
    return groups.length > 0 && isOpen.every(Boolean)
  }, [groups, isOpen])

  const onChangeProxy = useCallback(
    async (group: string, proxy: string): Promise<void> => {
      await mihomoChangeProxy(group, proxy)
      if (autoCloseConnection) {
        await mihomoCloseAllConnections(group)
      }
      mutate()
    },
    [autoCloseConnection, mutate]
  )

  const onProxyDelay = useCallback(
    async (
      proxy: ControllerProxiesDetail | ControllerGroupDetail,
      url?: string
    ): Promise<ControllerProxiesDelay> => {
      return await mihomoProxyDelay(proxy.name, url, getProviderName(proxy))
    },
    []
  )

  const settleTested = useCallback((names: string[]) => {
    setDelayingProxies((prev) => {
      if (!names.some((name) => prev.has(name))) return prev
      const next = new Set(prev)
      names.forEach((name) => next.delete(name))
      return next
    })
  }, [])
  const { recordDelay, flushDelays } = useDelayResults(mutate, settleTested)

  const onGroupDelay = useCallback(
    async (index: number): Promise<void> => {
      // A collapsed group has no virtual rows. Test its proxies on the first click too.
      const targets = isOpen[index]
        ? allProxies[index]
        : groups[index].all.filter((p) => p && includesIgnoreCase(p.name, searchValue[index]))
      if (!isOpen[index]) {
        setIsOpen((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
      }
      setDelaying((prev) => {
        const newDelaying = [...prev]
        newDelaying[index] = true
        return newDelaying
      })
      const names = targets.map((proxy) => proxy.name)
      setDelayingProxies((prev) => new Set([...prev, ...names]))
      try {
        await testProxiesDelay(targets, groups[index].testUrl, (name, delay) => {
          if (delay === undefined) settleTested([name])
          else recordDelay(name, delay)
        })
      } finally {
        flushDelays()
        // One fetch at the end picks up the core's latest choice for a url-test group.
        mutate()
        setDelaying((prev) => {
          const next = [...prev]
          next[index] = false
          return next
        })
        settleTested(names)
      }
    },
    [allProxies, groups, isOpen, searchValue, mutate, recordDelay, flushDelays, settleTested]
  )

  const toggleOpen = useCallback((index: number) => {
    setIsOpen((prev) => {
      const newOpen = [...prev]
      newOpen[index] = !prev[index]
      if (!prev[index]) {
        recentlyOpenedRef.current.add(index)
        setTimeout(() => recentlyOpenedRef.current.delete(index), 1000)
      }
      return newOpen
    })
  }, [])

  const toggleAll = useCallback(() => {
    setIsOpen((prev) => {
      const shouldExpand = !prev.every(Boolean)
      if (shouldExpand) {
        prev.forEach((v, i) => {
          if (!v) recentlyOpenedRef.current.add(i)
        })
        setTimeout(() => recentlyOpenedRef.current.clear(), 1000)
      }
      return Array(prev.length).fill(shouldExpand)
    })
  }, [])

  const updateSearchValue = useCallback((index: number, value: string) => {
    setSearchValue((prev) => {
      const newSearchValue = [...prev]
      newSearchValue[index] = value
      return newSearchValue
    })
  }, [])

  const scrollToCurrentProxy = useCallback(
    (index: number) => {
      if (!isOpen[index]) {
        setIsOpen((prev) => {
          const newOpen = [...prev]
          newOpen[index] = true
          return newOpen
        })
      }
      let i = 0
      for (let j = 0; j < index; j++) {
        i += groupCounts[j]
      }
      i += Math.floor(
        allProxies[index].findIndex((proxy) => proxy.name === groups[index].now) / cols
      )
      virtuosoRef.current?.scrollToIndex({
        index: Math.floor(i),
        align: 'start'
      })
    },
    [isOpen, groupCounts, allProxies, groups, cols]
  )

  const groupContent = useCallback(
    (index: number) => {
      const group = groups[index]
      if (!group) return <div>Never See This</div>

      const typeColorClass =
        groupTypeColor[group.type] || 'border-muted bg-muted text-muted-foreground'
      const isExpanded = groupCounts[index] > 0

      return (
        <div
          className="w-full px-2 pb-2"
        >
          <Card
            data-guide={index === 0 ? 'proxies-first-group' : undefined}
            data-guide-open={index === 0 ? `${isOpen[index]}` : undefined}
            className={cn('w-full relative isolate bg-card/50 backdrop-blur-3xl cursor-pointer py-0 transition-all duration-200 hover:bg-card/65', isExpanded ? 'z-10 shadow-md' : 'hover:shadow-sm')}
            role="button"
            tabIndex={0}
            onClick={() => toggleOpen(index)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                toggleOpen(index)
              }
            }}
          >
            <CardContent className="w-full px-4 py-3">
              <div className="flex justify-between items-center">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {group.icon ? (
                    <Avatar className="bg-transparent rounded-md shrink-0 size-9">
                      <AvatarImage src={groupIconSrc(group.icon)} />
                    </Avatar>
                  ) : (
                    <div className={cn('flex items-center justify-center shrink-0 size-9 rounded-md', typeColorClass)}>
                      {groupTypeIcon[group.type] || <Zap className="size-4" />}
                    </div>
                  )}
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold truncate leading-tight">
                        {group.name}
                      </span>
                      <Badge
                        variant="ghost"
                        className={cn(
                          'text-[10px] px-1.5 py-0 h-4 rounded font-semibold uppercase tracking-wider shrink-0',
                          typeColorClass
                        )}
                      >
                        {group.type}
                      </Badge>
                    </div>
                    <span className="text-xs text-muted-foreground truncate leading-tight">
                      {group.now}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <div className="flex items-center" onClick={(e) => e.stopPropagation()}>
                    <CollapseInput
                      value={searchValue[index]}
                      onValueChange={(v) => updateSearchValue(index, v)}
                    />
                    <Button
                      title={t('sider.locateCurrentNode')}
                      variant="ghost"
                      size="icon-sm"
                      onClick={() => scrollToCurrentProxy(index)}
                    >
                      <LocateFixed className="text-base" />
                    </Button>
                    <Button
                      title={t('sider.delayTest')}
                      variant="ghost"
                      size="icon-sm"
                      disabled={delaying[index]}
                      aria-busy={delaying[index]}
                      onClick={() => onGroupDelay(index)}
                    >
                      {delaying[index] ? (
                        <Spinner className="size-4" />
                      ) : (
                        <Gauge className="text-base" />
                      )}
                    </Button>
                  </div>
                  <ChevronDown
                    className={`transition-transform duration-200 ml-1 size-5 ${isOpen[index] ? 'rotate-180' : ''}`}
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )
    },
    [
      groups,
      groupCounts,
      isOpen,
      searchValue,
      delaying,
      toggleOpen,
      updateSearchValue,
      scrollToCurrentProxy,
      onGroupDelay,
      t
    ]
  )

  const itemContent = useCallback(
    (index: number, groupIndex: number) => {
      const currentGroupCounts = groupCountsRef.current
      const currentAllProxies = allProxiesRef.current
      const currentGroups = groupsRef.current
      let innerIndex = index
      currentGroupCounts.slice(0, groupIndex).forEach((count) => {
        innerIndex -= count
      })
      const isLastRow = innerIndex === currentGroupCounts[groupIndex] - 1
      const shouldAnimate = recentlyOpenedRef.current.has(groupIndex)
      return currentAllProxies[groupIndex] ? (
        <div className="flow-root">
          <div
            className={cn('mx-2 bg-card/30 border-x border-border/50', innerIndex === 0 && '-mt-5 pt-3', isLastRow && 'rounded-b-xl border-b shadow-sm mb-2', shouldAnimate && 'animate-proxy-row-enter')}
            style={shouldAnimate ? { animationDelay: `${Math.min(innerIndex * 0.04, 0.3)}s` } : undefined}
          >
            <div
              data-guide={groupIndex === 0 ? 'proxies-first-group-row' : undefined}
              className={cn(
                'grid gap-2 px-3 pt-2 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5',
                isLastRow && 'pb-3'
              )}
            >
              {Array.from({ length: cols }).map((_, i) => {
                const proxy = currentAllProxies[groupIndex][innerIndex * cols + i]
                if (!proxy) return null
                return (
                  <ProxyItem
                    key={proxy.name}
                    mutateProxies={mutate}
                    onProxyDelay={onProxyDelay}
                    onSelect={onChangeProxy}
                    proxy={proxy}
                    group={currentGroups[groupIndex]}
                    pingDisplay={pingDisplay}
                    selected={proxy.name === currentGroups[groupIndex]?.now}
                    isGroupDelaying={delayingProxies.has(proxy.name)}
                  />
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        <div>Never See This</div>
      )
    },
    [cols, mutate, onProxyDelay, onChangeProxy, pingDisplay, delayingProxies]
  )

  return (
    <BasePage
      title={t('pages.proxies.title')}
      showBackButton={fromHome}
      header={
        <>
          <Button
            size="icon-sm"
            variant="ghost"
            className="app-nodrag"
            title={allExpanded ? t('pages.proxies.collapseAll') : t('pages.proxies.expandAll')}
            onClick={toggleAll}
          >
            {allExpanded ? (
              <ChevronsDownUp className="text-lg" />
            ) : (
              <ChevronsUpDown className="text-lg" />
            )}
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            className="app-nodrag"
            title={t('pages.proxies.proxyGroupSettings')}
            onClick={() => setIsSettingModalOpen(true)}
          >
            <SlidersHorizontal className="text-lg" />
          </Button>
        </>
      }
    >
      {isSettingModalOpen && <ProxySettingModal onClose={() => setIsSettingModalOpen(false)} />}
      <div ref={scrollContainerRef} className="h-[calc(100vh-58px)]">
        <GroupedVirtuoso
          ref={virtuosoRef}
          context={iconLoadTick}
          groupCounts={groupCounts}
          groupContent={groupContent}
          itemContent={itemContent}
          isScrolling={(scrolling) => {
            if (scrolling && !hasScrolledRef.current) {
              hasScrolledRef.current = true
              scrollContainerRef.current?.setAttribute('data-scrolled', '')
            }
          }}
        />
      </div>
    </BasePage>
  )
}

export default Proxies
