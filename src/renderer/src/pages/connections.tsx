import BasePage from '@renderer/components/base/base-page'
import { mihomoCloseAllConnections, mihomoCloseConnection } from '@renderer/utils/ipc'
import { useConnectionsStore, useConnectionsStream } from '@renderer/store/connections-store'
import React, { useCallback, useMemo, useState } from 'react'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@renderer/components/ui/dropdown-menu'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput
} from '@renderer/components/ui/input-group'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@renderer/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { calcTraffic } from '@renderer/utils/calc'
import ConnectionItem from '@renderer/components/connections/connection-item'
import ConnectionTable from '@renderer/components/connections/connection-table'
import ProcessItem, { ProcessGroup } from '@renderer/components/connections/process-item'
import ConnectionsEmpty from '@renderer/components/connections/connections-empty'
import { Virtuoso } from 'react-virtuoso'
import { toast } from 'sonner'
import {
  bulkConnectionIds,
  connectionsForProcess,
  filterConnections,
  processKey,
  sortConnections
} from '@renderer/utils/connections'
import ConnectionDetailModal from '@renderer/components/connections/connection-detail-modal'
import { useAppConfig } from '@renderer/hooks/use-app-config'
import { includesIgnoreCase } from '@renderer/utils/includes'
import { useIconsStore, useProcessAppName, useProcessIcon } from '@renderer/store/icons-store'
import { useTranslation } from 'react-i18next'
import {
  AppWindow,
  ArrowDownNarrowWide,
  ArrowDownWideNarrow,
  ArrowLeft,
  History,
  List,
  Pause,
  Play,
  SearchX,
  SlidersHorizontal,
  Table2,
  TableOfContents,
  Trash2,
  Unplug,
  X
} from 'lucide-react'

const Connections: React.FC = () => {
  const { t } = useTranslation()
  const [filter, setFilter] = useState('')
  const { appConfig, patchAppConfig } = useAppConfig()
  const {
    connectionDirection = 'asc',
    connectionOrderBy = 'time',
    connectionListMode = 'process',
    connectionViewMode = 'list',
    connectionTableColumns = [
      'status',
      'establishTime',
      'type',
      'host',
      'process',
      'rule',
      'proxyChain',
      'remoteDestination',
      'uploadSpeed',
      'downloadSpeed',
      'upload',
      'download'
    ],
    connectionTableColumnWidths,
    connectionTableSortColumn,
    connectionTableSortDirection
  } = appConfig || {}
  useConnectionsStream()
  const info = useConnectionsStore((s) => s.info)
  const activeConnections = useConnectionsStore((s) => s.active)
  const closedConnections = useConnectionsStore((s) => s.closed)
  const isPaused = useConnectionsStore((s) => s.isPaused)
  const togglePause = useConnectionsStore((s) => s.togglePause)
  const clearClosed = useConnectionsStore((s) => s.clearClosed)

  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selected, setSelected] = useState<ControllerConnectionDetail>()

  const [tab, setTab] = useState('active')
  const [viewMode, setViewMode] = useState<'list' | 'table'>(connectionViewMode)
  const [visibleColumns, setVisibleColumns] = useState<Set<string>>(
    () => new Set(connectionTableColumns)
  )

  // Two-level navigation: null = process list, string = selected process path
  const [selectedPath, setSelectedPath] = useState<string | null>(null)
  const isClassicMode = connectionListMode === 'classic'
  const selectedProcess = isClassicMode ? null : selectedPath
  const isProcessListView = !isClassicMode && selectedProcess === null
  const isProcessDetailView = selectedProcess !== null

  const columnOptions = useMemo(
    () => [
      { key: 'status', label: t('connections.detail.status') },
      { key: 'establishTime', label: t('connections.detail.establishTime') },
      { key: 'type', label: t('connections.detail.connectionType') },
      { key: 'host', label: t('connections.detail.host') },
      { key: 'sniffHost', label: t('connections.detail.sniffHost') },
      { key: 'process', label: t('connections.detail.processName') },
      { key: 'processPath', label: t('connections.detail.processPath') },
      { key: 'rule', label: t('connections.detail.rule') },
      { key: 'proxyChain', label: t('connections.detail.proxyChain') },
      { key: 'sourceIP', label: t('connections.detail.sourceIP') },
      { key: 'sourcePort', label: t('connections.detail.sourcePort') },
      { key: 'destinationPort', label: t('connections.detail.destinationPort') },
      { key: 'inboundIP', label: t('connections.detail.inboundIP') },
      { key: 'inboundPort', label: t('connections.detail.inboundPort') },
      { key: 'uploadSpeed', label: t('connections.uploadSpeed') },
      { key: 'downloadSpeed', label: t('connections.downloadSpeed') },
      { key: 'upload', label: t('connections.uploadAmount') },
      { key: 'download', label: t('connections.downloadAmount') },
      { key: 'dscp', label: t('connections.detail.dscp') },
      { key: 'remoteDestination', label: t('connections.detail.remoteDestination') },
      { key: 'dnsMode', label: t('connections.detail.dnsMode') }
    ],
    [t]
  )

  // Build process groups from connections
  const processGroups = useMemo(() => {
    if (!isProcessListView) return []
    const groupMap = new Map<string, ProcessGroup>()

    const addToGroup = (conn: ControllerConnectionDetail, isActive: boolean) => {
      const processPath = processKey(conn)
      const processName = conn.metadata.process || conn.metadata.sourceIP || ''
      const existing = groupMap.get(processPath)
      if (existing) {
        if (isActive) {
          existing.activeCount++
          existing.totalUploadSpeed += conn.uploadSpeed || 0
          existing.totalDownloadSpeed += conn.downloadSpeed || 0
        } else {
          existing.closedCount++
        }
        existing.totalUpload += conn.upload
        existing.totalDownload += conn.download
      } else {
        groupMap.set(processPath, {
          processPath,
          processName,
          activeCount: isActive ? 1 : 0,
          closedCount: isActive ? 0 : 1,
          totalUpload: conn.upload,
          totalDownload: conn.download,
          totalUploadSpeed: isActive ? conn.uploadSpeed || 0 : 0,
          totalDownloadSpeed: isActive ? conn.downloadSpeed || 0 : 0
        })
      }
    }

    activeConnections.forEach((conn) => addToGroup(conn, true))
    closedConnections.forEach((conn) => addToGroup(conn, false))

    const groups: ProcessGroup[] = Array.from(groupMap.values())

    groups.sort((a, b) => {
      if (b.activeCount !== a.activeCount) return b.activeCount - a.activeCount
      return b.totalUpload + b.totalDownload - (a.totalUpload + a.totalDownload)
    })

    return groups
  }, [activeConnections, closedConnections, isProcessListView])

  const filteredProcessGroups = useMemo(() => {
    if (filter === '') return processGroups
    const appNames = useIconsStore.getState().appNames
    return processGroups.filter((pg) => {
      const name = pg.processPath ? appNames[pg.processPath] : undefined
      const searchable = [pg.processName, name, pg.processPath].filter(Boolean).join(' ')
      return includesIgnoreCase(searchable, filter)
    })
  }, [processGroups, filter])

  const activeInScope = useMemo(
    () => connectionsForProcess(activeConnections, selectedProcess),
    [activeConnections, selectedProcess]
  )
  const closedInScope = useMemo(
    () => connectionsForProcess(closedConnections, selectedProcess),
    [closedConnections, selectedProcess]
  )

  const rows = tab === 'active' ? activeInScope : closedInScope
  const filteredConnections = useMemo(() => {
    if (isProcessListView) return []
    const filtered = filterConnections(rows, filter)
    // Table sorting includes the list order as a tie-breaker in the same pass.
    return viewMode === 'list'
      ? sortConnections(filtered, connectionOrderBy, connectionDirection)
      : filtered
  }, [rows, filter, viewMode, isProcessListView, connectionOrderBy, connectionDirection])

  const closeConnections = useCallback(
    async (ids: string[] | null): Promise<void> => {
      if (tab === 'closed') return clearClosed(ids)
      try {
        if (ids === null) {
          await mihomoCloseAllConnections()
          return
        }
        // A single process can have thousands of sockets. Limit concurrent IPC calls
        // and continue if a connection disappears before its close request arrives.
        let firstError: PromiseRejectedResult | undefined
        for (let i = 0; i < ids.length; i += 16) {
          const results = await Promise.allSettled(ids.slice(i, i + 16).map(mihomoCloseConnection))
          firstError ??= results.find((result) => result.status === 'rejected')
        }
        if (firstError) toast.error(String(firstError.reason))
      } catch (error) {
        toast.error(String(error))
      }
    },
    [tab, clearClosed]
  )

  const closeConnection = useCallback(
    (id: string): void => {
      void closeConnections([id])
    },
    [closeConnections]
  )

  const handleColumnWidthChange = useCallback(
    async (widths: Record<string, number>) => {
      await patchAppConfig({ connectionTableColumnWidths: widths })
    },
    [patchAppConfig]
  )

  const handleSortChange = useCallback(
    async (column: string | null, direction: 'asc' | 'desc') => {
      await patchAppConfig({
        connectionTableSortColumn: column || undefined,
        connectionTableSortDirection: direction
      })
    },
    [patchAppConfig]
  )

  const handleTabChange = useCallback((value: string) => {
    setTab(value)
  }, [])

  const handleOrderByChange = useCallback(
    async (value: string) => {
      await patchAppConfig({
        connectionOrderBy: value as AppConfig['connectionOrderBy']
      })
    },
    [patchAppConfig]
  )

  const handleDirectionToggle = useCallback(async () => {
    await patchAppConfig({
      connectionDirection: connectionDirection === 'asc' ? 'desc' : 'asc'
    })
  }, [connectionDirection, patchAppConfig])

  const handleVisibleColumnToggle = useCallback(
    (key: string, checked: boolean) => {
      setVisibleColumns((prev) => {
        const next = new Set(prev)
        if (checked) {
          next.add(key)
        } else {
          next.delete(key)
        }
        void patchAppConfig({ connectionTableColumns: Array.from(next) })
        return next
      })
    },
    [patchAppConfig]
  )

  const handleProcessClick = useCallback((processPath: string) => {
    setSelectedPath(processPath)
    setFilter('')
    setTab('active')
  }, [])

  const handleBackToProcesses = useCallback(() => {
    setSelectedPath(null)
    setFilter('')
  }, [])

  const selectedProcessAppName = useProcessAppName(selectedProcess || '', selectedProcess !== null)

  const selectedProcessName = useMemo(() => {
    if (selectedProcess === null) return ''
    if (selectedProcessAppName) return selectedProcessAppName
    const row = activeInScope[0] ?? closedInScope[0]
    if (!row) return selectedProcess
    return row.metadata.process || row.metadata.sourceIP || t('pages.connections.unknownProcess')
  }, [selectedProcess, selectedProcessAppName, activeInScope, closedInScope, t])

  const selectedProcessIcon = useProcessIcon(selectedProcess || '', isProcessDetailView)

  const renderConnectionItem = useCallback(
    (i: number, connection: ControllerConnectionDetail) => {
      return (
        <ConnectionItem
          setSelected={setSelected}
          setIsDetailModalOpen={setIsDetailModalOpen}
          showProcess={!isProcessDetailView}
          close={closeConnection}
          index={i}
          key={connection.id}
          info={connection}
        />
      )
    },
    [isProcessDetailView, closeConnection]
  )

  const renderProcessItem = useCallback(
    (_i: number, process: ProcessGroup) => {
      return (
        <ProcessItem key={process.processPath} process={process} onClick={handleProcessClick} />
      )
    },
    [handleProcessClick]
  )

  const handleClearFilter = useCallback(() => setFilter(''), [])

  const availableClosedCount = closedInScope.length

  const filterEmptyState = (
    <ConnectionsEmpty
      icon={SearchX}
      title={t('pages.connections.emptyFilterTitle')}
      description={t('pages.connections.emptyFilterDescription')}
      action={{ label: t('pages.connections.clearFilter'), onClick: handleClearFilter }}
    />
  )

  const processesEmptyState =
    filter !== '' ? (
      filterEmptyState
    ) : (
      <ConnectionsEmpty
        icon={AppWindow}
        title={t('pages.connections.emptyProcessesTitle')}
        description={t('pages.connections.emptyProcessesDescription')}
      />
    )

  const connectionsEmptyState =
    filter !== '' ? (
      filterEmptyState
    ) : tab === 'active' ? (
      <ConnectionsEmpty
        icon={Unplug}
        title={t('pages.connections.emptyActiveTitle')}
        description={t('pages.connections.emptyActiveDescription')}
        // Opening an app that only has history lands on an empty "active" tab —
        // offer the way out instead of leaving a dead end.
        action={
          availableClosedCount > 0
            ? { label: t('pages.connections.showClosed'), onClick: () => setTab('closed') }
            : undefined
        }
      />
    ) : (
      <ConnectionsEmpty
        icon={History}
        title={t('pages.connections.emptyClosedTitle')}
        description={t('pages.connections.emptyClosedDescription')}
      />
    )

  const title = isProcessDetailView ? (
    <div className="flex min-w-0 items-center gap-2">
      {selectedProcessIcon ? (
        <img src={selectedProcessIcon} alt="" className="size-6 shrink-0 rounded-md" />
      ) : (
        <div className="size-6 shrink-0 rounded-md bg-muted flex items-center justify-center">
          <span className="text-[10px] font-semibold leading-none text-muted-foreground">
            {selectedProcessName.slice(0, 2).toUpperCase()}
          </span>
        </div>
      )}
      <span className="truncate max-w-[38vw]" title={selectedProcessName}>
        {selectedProcessName}
      </span>
    </div>
  ) : (
    t('pages.connections.title')
  )

  return (
    <BasePage
      title={title}
      header={
        <div className="flex items-center gap-1">
          <div className="flex h-8 items-center gap-1 whitespace-nowrap">
            <span className="px-1 text-muted-foreground">
              {'\u2191'} {calcTraffic(info.uploadTotal)}
            </span>
            <span className="px-1 text-muted-foreground">
              {'\u2193'} {calcTraffic(info.downloadTotal)}
            </span>
          </div>
          <Button
            className="app-nodrag shrink-0"
            title={
              isClassicMode
                ? t('pages.connections.groupByApp')
                : t('pages.connections.showAllConnections')
            }
            size="icon-sm"
            variant="ghost"
            onClick={async () => {
              // Back in the grouped view, the list of apps shows first
              setSelectedPath(null)
              await patchAppConfig({ connectionListMode: isClassicMode ? 'process' : 'classic' })
            }}
          >
            {isClassicMode ? <AppWindow className="text-lg" /> : <List className="text-lg" />}
          </Button>
          {!isProcessListView && (
            <Button
              className="app-nodrag shrink-0"
              title={
                viewMode === 'list'
                  ? t('pages.connections.switchToTable')
                  : t('pages.connections.switchToList')
              }
              size="icon-sm"
              variant="ghost"
              onClick={async () => {
                const newMode = viewMode === 'list' ? 'table' : 'list'
                setViewMode(newMode)
                await patchAppConfig({ connectionViewMode: newMode })
              }}
            >
              {viewMode === 'list' ? (
                <Table2 className="text-lg" />
              ) : (
                <TableOfContents className="text-lg" />
              )}
            </Button>
          )}
          <Button
            className="app-nodrag shrink-0"
            title={isPaused ? t('connections.resume') : t('connections.pause')}
            size="icon-sm"
            variant="ghost"
            onClick={togglePause}
          >
            {isPaused ? <Play className="text-lg" /> : <Pause className="text-lg" />}
          </Button>
          {!isProcessListView && (
            <div className="relative flex items-center">
              <Button
                className="app-nodrag shrink-0"
                title={
                  tab === 'active'
                    ? t('pages.connections.closeAll')
                    : t('pages.connections.clearClosed')
                }
                size="icon-sm"
                variant="ghost"
                disabled={filteredConnections.length === 0}
                onClick={() => {
                  void closeConnections(
                    bulkConnectionIds(filteredConnections, selectedProcess, filter)
                  )
                }}
              >
                {tab === 'active' ? (
                  <X className="size-4" />
                ) : (
                  <Trash2 className="relative -top-px size-4" />
                )}
              </Button>
              <Badge className="absolute -top-0.5 -right-0.5 min-w-3 h-3 justify-center px-0.5 text-[8px] leading-none">
                {filteredConnections.length}
              </Badge>
            </div>
          )}
        </div>
      }
    >
      {isDetailModalOpen && selected && (
        <ConnectionDetailModal onClose={() => setIsDetailModalOpen(false)} connection={selected} />
      )}
      <div className="overflow-x-auto sticky top-0 z-40">
        <div className="flex px-2 pb-2 gap-2">
          {isProcessListView ? (
            <>
              <div className="flex h-8 items-center">
                <span className="mr-2 text-sm text-muted-foreground whitespace-nowrap">
                  {t('pages.connections.processes')}
                </span>
                <Badge variant="default" className="min-w-5 justify-center px-1.5 leading-none">
                  {processGroups.length}
                </Badge>
              </div>
              <InputGroup className="h-8 w-45 min-w-30">
                <InputGroupInput
                  className="h-8 text-sm"
                  value={filter}
                  placeholder={t('common.filter')}
                  onChange={(event) => setFilter(event.target.value)}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    variant="ghost"
                    className={filter ? '' : 'opacity-0 pointer-events-none'}
                    disabled={!filter}
                    aria-label={t('pages.connections.clearFilter')}
                    onClick={() => setFilter('')}
                  >
                    <X className="text-base" />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </>
          ) : (
            <>
              {!isClassicMode && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1 shrink-0"
                  onClick={handleBackToProcesses}
                >
                  <ArrowLeft className="size-4" />
                  {t('pages.connections.backToProcesses')}
                </Button>
              )}
              <Tabs value={tab} onValueChange={handleTabChange} className="w-fit">
                <TabsList>
                  <TabsTrigger value="active" className="gap-2">
                    <Badge variant="default" className="min-w-5 justify-center px-1 leading-none">
                      {activeInScope.length}
                    </Badge>
                    <span>{t('pages.connections.active')}</span>
                  </TabsTrigger>
                  <TabsTrigger value="closed" className="gap-2">
                    <Badge
                      variant="destructive"
                      className="min-w-5 justify-center px-1 leading-none"
                    >
                      {closedInScope.length}
                    </Badge>
                    <span>{t('pages.connections.closed')}</span>
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <InputGroup className="h-8 w-45 min-w-30">
                <InputGroupInput
                  className="h-8 text-sm"
                  value={filter}
                  placeholder={t('common.filter')}
                  onChange={(event) => setFilter(event.target.value)}
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupButton
                    size="icon-xs"
                    variant="ghost"
                    className={filter ? '' : 'opacity-0 pointer-events-none'}
                    disabled={!filter}
                    aria-label={t('pages.connections.clearFilter')}
                    onClick={() => setFilter('')}
                  >
                    <X className="text-base" />
                  </InputGroupButton>
                </InputGroupAddon>
              </InputGroup>

              {viewMode === 'table' && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="secondary" className="gap-1.5">
                      <SlidersHorizontal className="text-2xl" />
                      {t('pages.connections.tableColumns')}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    className="w-64"
                    aria-label={t('pages.connections.tableColumns')}
                  >
                    {columnOptions.map((option) => (
                      <DropdownMenuCheckboxItem
                        key={option.key}
                        checked={visibleColumns.has(option.key)}
                        onCheckedChange={(checked) =>
                          handleVisibleColumnToggle(option.key, checked)
                        }
                      >
                        {option.label}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}

              {viewMode === 'list' && (
                <>
                  <Select value={connectionOrderBy} onValueChange={handleOrderByChange}>
                    <SelectTrigger size="sm" className="min-w-50">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="upload">{t('connections.uploadAmount')}</SelectItem>
                      <SelectItem value="download">{t('connections.downloadAmount')}</SelectItem>
                      <SelectItem value="uploadSpeed">{t('connections.uploadSpeed')}</SelectItem>
                      <SelectItem value="downloadSpeed">
                        {t('connections.downloadSpeed')}
                      </SelectItem>
                      <SelectItem value="time">{t('pages.connections.time')}</SelectItem>
                      <SelectItem value="process">{t('connections.detail.processName')}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    className="border flex items-center justify-center p-0 bg-clip-border"
                    size="icon-sm"
                    variant="secondary"
                    onClick={handleDirectionToggle}
                  >
                    {connectionDirection === 'asc' ? (
                      <ArrowDownNarrowWide className="text-lg" />
                    ) : (
                      <ArrowDownWideNarrow className="text-lg" />
                    )}
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>
      <div className="h-[calc(100vh-106px)] mt-px mb-2">
        {isProcessListView ? (
          filteredProcessGroups.length === 0 ? (
            processesEmptyState
          ) : (
            <Virtuoso data={filteredProcessGroups} itemContent={renderProcessItem} />
          )
        ) : viewMode === 'list' ? (
          filteredConnections.length === 0 ? (
            connectionsEmptyState
          ) : (
            <Virtuoso data={filteredConnections} itemContent={renderConnectionItem} />
          )
        ) : (
          <ConnectionTable
            emptyState={connectionsEmptyState}
            connections={filteredConnections}
            listOrderBy={connectionOrderBy}
            listDirection={connectionDirection}
            setSelected={setSelected}
            setIsDetailModalOpen={setIsDetailModalOpen}
            close={closeConnection}
            visibleColumns={visibleColumns}
            initialColumnWidths={connectionTableColumnWidths}
            initialSortColumn={connectionTableSortColumn}
            initialSortDirection={connectionTableSortDirection}
            onColumnWidthChange={handleColumnWidthChange}
            onSortChange={handleSortChange}
          />
        )}
      </div>
    </BasePage>
  )
}

export default Connections
