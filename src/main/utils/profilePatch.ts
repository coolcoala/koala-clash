import yaml, { isMap, isScalar, isSeq, visit } from 'yaml'
import type { Document, YAMLMap, YAMLSeq } from 'yaml'
import { parseYaml, parseYamlDocument } from './yaml'

// The user's edits of a subscription profile, kept apart from it so that they survive its updates.
// A path leads through map keys and through list items. Items are known by their name (proxies,
// groups) or by their text (rules, group members), never by their position, which the next version
// of the subscription may change.
type PatchSegment = string | { id: string }
type PatchPath = PatchSegment[]

export type PatchOp =
  | { op: 'set'; path: PatchPath; value: unknown }
  | { op: 'delete'; path: PatchPath }
  | { op: 'remove'; path: PatchPath; id: string }
  // An item is placed after the one it followed in the edited list, else before the next item that
  // kept its place, else at the start of the list
  | { op: 'insert'; path: PatchPath; value: unknown; after: string | null; before: string | null }
  | { op: 'move'; path: PatchPath; id: string; after: string | null; before: string | null }

const PATCH_VERSION = 1

type PlainMap = Record<string, unknown>

function isPlainObject(value: unknown): value is PlainMap {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function asMap(value: unknown): PlainMap {
  return isPlainObject(value) ? value : {}
}

function isEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => isEqual(item, b[index]))
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a)
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => key in b && isEqual(a[key], b[key]))
    )
  }
  return false
}

function primitiveId(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return null
}

function itemId(item: unknown): string | null {
  return isPlainObject(item) ? primitiveId(item.name) : primitiveId(item)
}

// Lists merged item by item. Any other list is replaced whole once the user edits it
function isItemList(path: PatchPath): boolean {
  const [first, second, third] = path
  switch (path.length) {
    case 1:
      return first === 'proxies' || first === 'proxy-groups' || first === 'rules'
    case 2:
      return first === 'sub-rules'
    case 3:
      return (
        first === 'proxy-groups' &&
        typeof second === 'object' &&
        (third === 'proxies' || third === 'use')
      )
    default:
      return false
  }
}

export function diffProfile(base: unknown, edited: unknown): PatchOp[] {
  const ops: PatchOp[] = []
  diffValue(asMap(base), asMap(edited), [], ops)
  return ops
}

function diffValue(base: unknown, edited: unknown, path: PatchPath, ops: PatchOp[]): void {
  if (isEqual(base, edited)) return
  if (isPlainObject(base) && isPlainObject(edited)) {
    for (const key of Object.keys(edited)) {
      if (key in base) {
        diffValue(base[key], edited[key], [...path, key], ops)
      } else {
        ops.push({ op: 'set', path: [...path, key], value: edited[key] })
      }
    }
    for (const key of Object.keys(base)) {
      if (!(key in edited)) ops.push({ op: 'delete', path: [...path, key] })
    }
    return
  }
  if (
    Array.isArray(base) &&
    Array.isArray(edited) &&
    isItemList(path) &&
    base.every((item) => itemId(item) !== null) &&
    edited.every((item) => itemId(item) !== null)
  ) {
    diffList(base, edited, path, ops)
    return
  }
  ops.push({ op: 'set', path, value: edited })
}

interface ListItem {
  id: string
  value: unknown
}

function diffList(base: unknown[], edited: unknown[], path: PatchPath, ops: PatchOp[]): void {
  // A list naming an item twice is taken by its first one
  const unique = (list: unknown[]): ListItem[] => {
    const seen = new Set<string>()
    const items: ListItem[] = []
    for (const value of list) {
      const id = itemId(value) as string
      if (seen.has(id)) continue
      seen.add(id)
      items.push({ id, value })
    }
    return items
  }
  const baseItems = unique(base)
  const editedItems = unique(edited)
  const basePosition = new Map(baseItems.map((item, position) => [item.id, position]))
  const editedIds = new Set(editedItems.map((item) => item.id))
  const stable = keptOrder(
    editedItems
      .filter((item) => basePosition.has(item.id))
      .map((item) => ({ id: item.id, position: basePosition.get(item.id) as number }))
  )

  for (const item of baseItems) {
    if (!editedIds.has(item.id)) ops.push({ op: 'remove', path, id: item.id })
  }
  let before: string | null = null
  const nextStable: (string | null)[] = []
  for (let index = editedItems.length - 1; index >= 0; index--) {
    nextStable[index] = before
    if (stable.has(editedItems[index].id)) before = editedItems[index].id
  }
  editedItems.forEach((item, index) => {
    if (stable.has(item.id)) return
    const after = index > 0 ? editedItems[index - 1].id : null
    if (basePosition.has(item.id)) {
      ops.push({ op: 'move', path, id: item.id, after, before: nextStable[index] })
    } else {
      ops.push({ op: 'insert', path, value: item.value, after, before: nextStable[index] })
    }
  })
  const baseValues = new Map(baseItems.map((item) => [item.id, item.value]))
  for (const item of editedItems) {
    if (baseValues.has(item.id)) {
      diffValue(baseValues.get(item.id), item.value, [...path, { id: item.id }], ops)
    }
  }
}

// The largest set of items whose order the edit kept (a longest increasing subsequence of their
// positions in the base list); the others the user moved
function keptOrder(items: { id: string; position: number }[]): Set<string> {
  const tails: number[] = []
  const previous: number[] = []
  items.forEach((item, index) => {
    let low = 0
    let high = tails.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (items[tails[middle]].position < item.position) low = middle + 1
      else high = middle
    }
    previous[index] = low > 0 ? tails[low - 1] : -1
    tails[low] = index
  })
  const kept = new Set<string>()
  for (let index = tails.length ? tails[tails.length - 1] : -1; index !== -1; ) {
    kept.add(items[index].id)
    index = previous[index]
  }
  return kept
}

// The same edits apply to plain values and, keeping comments and layout, to a YAML document
interface Tree {
  isMap(node: unknown): boolean
  isList(node: unknown): boolean
  get(map: unknown, key: string): unknown
  set(map: unknown, key: string, node: unknown): void
  remove(map: unknown, key: string): void
  // The list's own array, changed in place
  items(list: unknown): unknown[]
  id(node: unknown): string | null
  create(value: unknown): unknown
}

const plainTree: Tree = {
  isMap: isPlainObject,
  isList: Array.isArray,
  get: (map, key) => (map as PlainMap)[key],
  set: (map, key, node) => {
    ;(map as PlainMap)[key] = node
  },
  remove: (map, key) => {
    delete (map as PlainMap)[key]
  },
  items: (list) => list as unknown[],
  id: itemId,
  create: (value) => structuredClone(value)
}

function documentTree(doc: Document): Tree {
  return {
    isMap: (node) => isMap(node),
    isList: (node) => isSeq(node),
    get: (map, key) => (map as YAMLMap).get(key, true),
    set: (map, key, node) => (map as YAMLMap).set(key, node),
    remove: (map, key) => {
      ;(map as YAMLMap).delete(key)
    },
    items: (list) => (list as YAMLSeq).items,
    id: (node) => {
      if (isScalar(node)) return primitiveId(node.value)
      return isMap(node) ? primitiveId(node.get('name')) : null
    },
    create: (value) => doc.createNode(value)
  }
}

function resolve(tree: Tree, root: unknown, path: PatchPath): unknown {
  let node = root
  for (const segment of path) {
    if (typeof segment === 'string') {
      if (!tree.isMap(node)) return undefined
      node = tree.get(node, segment)
    } else {
      if (!tree.isList(node)) return undefined
      node = tree.items(node).find((item) => tree.id(item) === segment.id)
    }
  }
  return node
}

function placeIndex(
  tree: Tree,
  items: unknown[],
  after: string | null,
  before: string | null
): number {
  if (after === null) return 0
  const afterIndex = items.findIndex((item) => tree.id(item) === after)
  if (afterIndex !== -1) return afterIndex + 1
  if (before === null) return items.length
  const beforeIndex = items.findIndex((item) => tree.id(item) === before)
  return beforeIndex !== -1 ? beforeIndex : 0
}

// An edit of something the new version no longer has is left out
function applyOp(tree: Tree, root: unknown, op: PatchOp): void {
  if (op.op === 'set' || op.op === 'delete') {
    const parent = resolve(tree, root, op.path.slice(0, -1))
    const last = op.path[op.path.length - 1]
    if (typeof last === 'string') {
      if (!tree.isMap(parent)) return
      if (op.op === 'set') tree.set(parent, last, tree.create(op.value))
      else tree.remove(parent, last)
      return
    }
    if (!tree.isList(parent)) return
    const items = tree.items(parent)
    const index = items.findIndex((item) => tree.id(item) === last.id)
    if (index === -1) return
    if (op.op === 'set') items[index] = tree.create(op.value)
    else items.splice(index, 1)
    return
  }
  const list = resolve(tree, root, op.path)
  if (!tree.isList(list)) return
  const items = tree.items(list)
  switch (op.op) {
    case 'remove':
      for (let index = items.length - 1; index >= 0; index--) {
        if (tree.id(items[index]) === op.id) items.splice(index, 1)
      }
      return
    case 'insert': {
      const id = itemId(op.value)
      const existing = items.findIndex((item) => tree.id(item) === id)
      // The user's version of an item the subscription now has as well wins
      if (existing !== -1) {
        if (isPlainObject(op.value)) items[existing] = tree.create(op.value)
        return
      }
      items.splice(placeIndex(tree, items, op.after, op.before), 0, tree.create(op.value))
      return
    }
    case 'move': {
      const from = items.findIndex((item) => tree.id(item) === op.id)
      if (from === -1) return
      const [node] = items.splice(from, 1)
      items.splice(placeIndex(tree, items, op.after, op.before), 0, node)
    }
  }
}

function hasAliases(doc: Document): boolean {
  let found = false
  visit(doc, {
    Alias: () => {
      found = true
      return visit.BREAK
    }
  })
  return found
}

export function applyProfilePatch(content: string, ops: PatchOp[]): string {
  const doc = parseYamlDocument(content)
  if (doc.errors.length) throw doc.errors[0]
  // Anchors and merge keys are only followed in plain values, which loses the layout of the text
  if (hasAliases(doc)) {
    const profile = asMap(parseYaml(content))
    for (const op of ops) applyOp(plainTree, profile, op)
    return yaml.stringify(profile, { lineWidth: 0 })
  }
  if (!isMap(doc.contents)) doc.contents = doc.createNode({}) as typeof doc.contents
  const tree = documentTree(doc)
  for (const op of ops) applyOp(tree, doc.contents, op)
  return doc.toString({ lineWidth: 0, flowCollectionPadding: false })
}

export function serializeProfilePatch(ops: PatchOp[]): string {
  return JSON.stringify({ version: PATCH_VERSION, ops }, null, 2)
}

export function parseProfilePatch(content: string): PatchOp[] {
  const data = JSON.parse(content) as { version?: number; ops?: PatchOp[] }
  return data.version === PATCH_VERSION && Array.isArray(data.ops) ? data.ops : []
}
