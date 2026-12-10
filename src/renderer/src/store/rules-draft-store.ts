import { create } from 'zustand'
import { loadYaml } from '@renderer/utils/yaml'
import { getProfileParseStr, getRuleStr } from '@renderer/utils/ipc'
import { RuleScope, ruleScopeOf } from '../../../shared/rule-check'
import {
  buildDraftData,
  collectTargets,
  countChanges,
  parseOverrides,
  parseProfileRuleLines,
  pinBeforeMatch,
  RulesDraftData
} from '@renderer/utils/rule-overrides'

// Unsaved edits of one profile's rules. They live here, not in the page, so leaving the rules
// page keeps them: coming back shows the same edit, and the sidebar marks the page meanwhile.
// They last until saved, discarded or the app quits.

export interface RulesDraft {
  profileId: string
  // where Save and Cancel go back to
  returnTo: string
  status: 'loading' | 'ready' | 'error'
  error?: string
  profileLines: string[]
  targets: string[]
  ruleSets: string[]
  // what the profile defines, to tell which own rules the core would refuse
  scope: RuleScope
  // opened from «Исправить»: show only the rules that do not work
  onlyBroken: boolean
  // as loaded, to count edits against
  initial?: RulesDraftData
  data?: RulesDraftData
  // the rule file as read, so the YAML editor can still fix it when the list could not be built
  fileText?: string
  changes: number
  // the YAML editor's text while it is open, with the text it opened with
  yaml: { text: string; entry: string } | null
}

export const isDraftDirty = (draft: RulesDraft | null): boolean =>
  !!draft && (draft.changes > 0 || (!!draft.yaml && draft.yaml.text !== draft.yaml.entry))

interface RulesDraftStore {
  draft: RulesDraft | null
  open: (profileId: string, returnTo: string, options?: { onlyBroken?: boolean }) => Promise<void>
  change: (data: RulesDraftData) => void
  setYaml: (yaml: RulesDraft['yaml']) => void
  setOnlyBroken: (onlyBroken: boolean) => void
  close: () => void
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e))

export const useRulesDraftStore = create<RulesDraftStore>((set, get) => ({
  draft: null,

  open: async (profileId, returnTo, options) => {
    const onlyBroken = options?.onlyBroken ?? false
    const current = get().draft
    if (current?.profileId === profileId) {
      set({ draft: { ...current, returnTo, onlyBroken: onlyBroken || current.onlyBroken } })
      return
    }
    const base: RulesDraft = {
      profileId,
      returnTo,
      status: 'loading',
      profileLines: [],
      targets: [],
      ruleSets: [],
      scope: ruleScopeOf(null),
      onlyBroken,
      changes: 0,
      yaml: null
    }
    set({ draft: base })

    let fileText: string | undefined
    let next: RulesDraft
    try {
      fileText = await getRuleStr(profileId)
      const profile = loadYaml(await getProfileParseStr(profileId))
      const profileLines = parseProfileRuleLines(profile)
      const providers = (profile as Record<string, unknown> | null)?.['rule-providers']
      const data = pinBeforeMatch(buildDraftData(profileLines, parseOverrides(fileText)))
      next = {
        ...base,
        fileText,
        status: 'ready',
        profileLines,
        targets: collectTargets(profile),
        ruleSets: providers && typeof providers === 'object' ? Object.keys(providers) : [],
        scope: ruleScopeOf(profile),
        initial: data,
        data
      }
    } catch (e) {
      // with the file read, the YAML editor can still fix it
      next = { ...base, fileText, status: 'error', error: message(e) }
    }
    // closed or switched to another profile while loading
    if (get().draft?.profileId !== profileId || get().draft?.status !== 'loading') return
    set({ draft: next })
  },

  change: (data) => {
    const draft = get().draft
    if (!draft?.initial) return
    set({ draft: { ...draft, data, changes: countChanges(draft.initial, data) } })
  },

  setYaml: (yaml) => {
    const draft = get().draft
    if (draft) set({ draft: { ...draft, yaml } })
  },

  setOnlyBroken: (onlyBroken) => {
    const draft = get().draft
    if (draft) set({ draft: { ...draft, onlyBroken } })
  },

  close: () => set({ draft: null })
}))
