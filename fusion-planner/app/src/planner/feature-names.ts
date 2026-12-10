import { featureSheet, type FeatureSheet, type FeatureSheets } from '@toolpath/dfm/model'

/*
  A feature's name from its datasheet, as quoting names it (`featureName`, ported unchanged in
  `../quoting/estimate/dfm/not-machined.ts`), and the datasheets the add-in keeps read as quoting's
  server reads them.
*/

export { featureName } from '../quoting/estimate/dfm/not-machined'

/**
 * The datasheets the add-in keeps (`sheets.json`: each feature's as Toolpath sent it, by tag; null
 * where it sent none) read as quoting's server reads them, by lower-cased tag.
 */
export const sheetsOf = (raw: unknown): FeatureSheets => {
  const sheets: Record<string, FeatureSheet> = {}
  if (raw && typeof raw === 'object') {
    for (const [tag, datasheet] of Object.entries(raw)) {
      if (datasheet) {
        sheets[tag.toLowerCase()] = featureSheet(datasheet)
      }
    }
  }
  return sheets
}
