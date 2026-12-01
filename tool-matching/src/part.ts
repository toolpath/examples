import {
  PartResponseFromJSON,
  UpdatePartOperationFeatureDetailsEnum,
  uploadToPresignedUrl,
  waitForJob,
  type createToolpathClient,
} from '@toolpath/api'
import { withoutInvalid } from '@toolpath/tool-matching/invalid'
import { withDatasheets, type PartReport } from '@toolpath/tool-matching/part'

export interface Part {
  name: string
  /** The report as the API sent it, which the viewer draws. */
  json: unknown
  /** The report with each feature's datasheet, which matching reads. */
  report: PartReport
  /** Features the analysis found can't be cut: matching leaves them out, so the viewer does too. */
  invalid: Array<string>
}

/** Uploads a CAD file, analyzes it, and reads back everything the page needs. */
export const analyzePart = async (
  client: ReturnType<typeof createToolpathClient>,
  file: File,
  onStatus: (status: string) => void,
): Promise<Part> => {
  onStatus('Uploading')
  const { partId, uploadUrl } = await client.parts.createPart({ filename: file.name })
  await uploadToPresignedUrl(uploadUrl, file)

  // The billed step: one analysis per part.
  onStatus('Analyzing')
  const { jobId } = await client.parts.updatePart({
    id: partId,
    featureDetails: UpdatePartOperationFeatureDetailsEnum.True,
    idempotencyKey: crypto.randomUUID(),
  })
  await waitForJob(client, jobId)

  onStatus('Reading the report')
  const json = await (await client.parts.getPartRaw({ id: partId, jobId })).raw.json()
  const report = PartResponseFromJSON(json)

  // The report leaves out each feature's datasheet, which matching needs. Read them, 50 at a time.
  const ids = [...new Set(report.features.map((feature) => feature.featureId))]
  const datasheets = []
  for (let start = 0; start < ids.length; start += 50) {
    const batch = ids.slice(start, start + 50).join(',')
    datasheets.push(
      ...(await client.features.getPartFeatures({ id: partId, ids: batch })).datasheets,
    )
  }

  const { report: withSheets, suppressed } = withoutInvalid(withDatasheets(report, datasheets))
  return { name: file.name, json, report: withSheets, invalid: suppressed }
}
