import dayjs from 'dayjs'
import { includesIgnoreCase } from './includes'

type Connection = ControllerConnectionDetail
type SortValue = (row: Connection) => string | number

export function processKey({ metadata }: Connection): string {
  return metadata.processPath || metadata.process || metadata.sourceIP || ''
}

export function connectionsForProcess(rows: Connection[], process: string | null): Connection[] {
  return process === null ? rows : rows.filter((row) => processKey(row) === process)
}

export function filterConnections(rows: Connection[], filter: string): Connection[] {
  if (!filter) return rows
  return rows.filter(({ metadata, chains, rule, rulePayload }) => {
    const searchable = [
      metadata.process,
      metadata.host,
      metadata.sniffHost,
      metadata.destinationIP,
      metadata.remoteDestination,
      metadata.sourceIP,
      chains?.[0],
      rule,
      rulePayload
    ]
      .filter(Boolean)
      .join(' ')
    return includesIgnoreCase(searchable, filter)
  })
}

// Only the unfiltered classic view may use the core's global close command.
// An empty process path is a real group, and an empty match must remain a no-op.
export function bulkConnectionIds(
  rows: Connection[],
  process: string | null,
  filter: string
): string[] | null {
  return process === null && !filter ? null : rows.map(({ id }) => id)
}

const collator = new Intl.Collator()
export const connectionTime = (row: Connection): number => dayjs(row.start).unix()

const listValues: Record<AppConfig['connectionOrderBy'], SortValue> = {
  time: connectionTime,
  process: (row) => row.metadata.process || '',
  upload: (row) => row.upload,
  download: (row) => row.download,
  uploadSpeed: (row) => row.uploadSpeed || 0,
  downloadSpeed: (row) => row.downloadSpeed || 0
}

function compare(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  if (typeof a === 'string' && typeof b === 'string') return collator.compare(a, b)
  return 0
}

export function sortConnections(
  rows: Connection[],
  orderBy: AppConfig['connectionOrderBy'],
  direction: AppConfig['connectionDirection'],
  column?: { value: SortValue; direction: 'asc' | 'desc' }
): Connection[] {
  const listValue = listValues[orderBy]
  if (rows.length < 2 || (!listValue && !column)) return rows
  // The list historically shows newest first for ascending time. The table uses
  // ordinary ascending time and keeps the list order as its stable tie-breaker.
  const listSign = (direction === 'asc' ? 1 : -1) * (orderBy === 'time' ? -1 : 1)
  const sign = column ? (column.direction === 'asc' ? 1 : -1) : listSign
  const primary = column?.value ?? listValue
  const secondary = column && primary !== listValue ? listValue : undefined
  const keyed = rows.map((row) => ({
    row,
    key: primary(row),
    tie: undefined as string | number | undefined
  }))
  keyed.sort((a, b) => {
    const result = compare(a.key, b.key)
    if (result || !secondary) return sign * result
    // Calculate expensive secondary values only for rows with equal primary keys.
    a.tie ??= secondary(a.row)
    b.tie ??= secondary(b.row)
    return listSign * compare(a.tie, b.tie)
  })
  return keyed.map(({ row }) => row)
}
