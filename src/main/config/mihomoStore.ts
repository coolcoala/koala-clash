import { readFile } from 'fs/promises'
import { controledMihomoConfigPath } from '../utils/dirs'
import { parseYaml } from '../utils/yaml'
import { defaultControledMihomoConfig } from '../utils/template'

let controledMihomoConfig: Partial<MihomoConfig> // mihomo.yaml

export async function getControledMihomoConfig(force = false): Promise<Partial<MihomoConfig>> {
  if (force || !controledMihomoConfig) {
    const data = await readFile(controledMihomoConfigPath(), 'utf-8')
    controledMihomoConfig =
      parseYaml<Partial<MihomoConfig>>(data) || structuredClone(defaultControledMihomoConfig)
  }
  if (typeof controledMihomoConfig !== 'object')
    controledMihomoConfig = structuredClone(defaultControledMihomoConfig)
  return controledMihomoConfig
}
