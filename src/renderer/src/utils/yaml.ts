import { CORE_SCHEMA, loadAll, mergeTag } from 'js-yaml'

// Profiles merge with `<<: *anchor`, which js-yaml 5 leaves out of its default schema
const schema = CORE_SCHEMA.withTags(mergeTag)

// js-yaml 5 throws on text with no document (empty or only comments); the callers expect
// undefined there, as js-yaml 4 gave
export function loadYaml(text: string): unknown {
  const docs = loadAll(text, { schema })
  if (docs.length > 1) throw new Error('expected a single YAML document')
  return docs[0]
}
