import { expect, it, vi } from 'vitest'
import {
  bulkConnectionIds,
  connectionsForProcess,
  connectionTime,
  filterConnections,
  sortConnections
} from '@renderer/utils/connections'

function row(
  id: string,
  processPath: string,
  host: string,
  second: string
): ControllerConnectionDetail {
  return {
    id,
    start: '2026-12-12T12:00:' + second + 'Z',
    metadata: { processPath, process: processPath.split('/').pop(), host }
  } as ControllerConnectionDetail
}

const a = row('1', '/one/browser', 'a.example', '01.900')
const b = row('2', '/two/browser', 'b.example', '02.500')
const c = row('3', '/one/browser', 'b.example', '01.100')
const rows = [a, b, c]

it('limits bulk actions to a single process even without a search term', () => {
  const scope = connectionsForProcess(rows, '/one/browser')
  expect(bulkConnectionIds(scope, '/one/browser', '')).toEqual(['1', '3'])
  const matching = filterConnections(scope, 'B.EXAMPLE')
  expect(bulkConnectionIds(matching, '/one/browser', 'B.EXAMPLE')).toEqual(['3'])
  expect(bulkConnectionIds(filterConnections(rows, 'b.'), null, 'b.')).toEqual(['2', '3'])
  expect(bulkConnectionIds(rows, null, '')).toBeNull()
})

it('distinguishes unknown processes and empty matches from a global action', () => {
  const unknown = row('4', '', 'a.example', '01.000')
  const scope = connectionsForProcess([...rows, unknown], '')
  expect(bulkConnectionIds(scope, '', '')).toEqual(['4'])
  expect(bulkConnectionIds([], null, 'no match')).toEqual([])
  expect(bulkConnectionIds([], '/one/browser', '')).toEqual([])
})

it('sorts time newest first in lists, preserving input order within a second', () => {
  expect(sortConnections(rows, 'time', 'asc')).toEqual([b, a, c])
  expect(sortConnections(rows, 'time', 'desc')).toEqual([a, c, b])
  expect(sortConnections(rows, 'time', 'asc', { value: connectionTime, direction: 'asc' })).toEqual(
    [a, c, b]
  )
  expect(rows).toEqual([a, b, c])
})

it('evaluates each table key once and preserves the list order for equal table keys', () => {
  const host = vi.fn((entry: ControllerConnectionDetail) => entry.metadata.host)
  expect(sortConnections(rows, 'time', 'desc', { value: host, direction: 'desc' })).toEqual([
    c,
    b,
    a
  ])
  expect(host).toHaveBeenCalledTimes(rows.length)
  expect(sortConnections(rows, 'time', 'asc', { value: host, direction: 'desc' })).toEqual([
    b,
    c,
    a
  ])
})

it('uses numeric rather than lexical order for traffic and treats missing speed as zero', () => {
  const input = [{ ...a, downloadSpeed: 20 }, b, { ...c, downloadSpeed: 100 }]
  expect(sortConnections(input, 'downloadSpeed', 'asc').map((entry) => entry.id)).toEqual([
    '2',
    '1',
    '3'
  ])
})
