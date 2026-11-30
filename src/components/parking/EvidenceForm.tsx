import { useState } from 'react'
import { evidenceSchema } from '../../api/reviewValidation'
import type { Evidence } from '../../api/reviewValidation'

const emptyEvidence = (): Evidence => ({
  method: 'on_site_signage',
  checkedAt: '',
  references: [],
  fee: { value: 'unknown', statement: '', references: [] },
  access: { value: 'unknown', statement: '', references: [] },
  availability: { value: 'unknown', statement: '', references: [] },
  physicalLocation: { value: 'uncertain', statement: '', references: [] },
  restrictions: {
    maxStayMinutes: null,
    parkingDiscRequired: false,
    timeConditions: [],
    vehicleConditions: [],
  },
  resolutions: [],
  justification: '',
})
export function Citations({
  count,
  value,
  onChange,
}: {
  count: number
  value: number[]
  onChange: (value: number[]) => void
}) {
  return (
    <fieldset className="citations">
      <legend>Cited references (select at least one)</legend>
      {count === 0 && <p>Add real references first.</p>}
      {Array.from({ length: count }, (_, index) => (
        <label key={index}>
          <input
            type="checkbox"
            checked={value.includes(index)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, index] : value.filter((v) => v !== index))
            }
          />
          Reference {index + 1}
        </label>
      ))}
    </fieldset>
  )
}
export default function EvidenceForm({
  conflicts,
  onChange,
}: {
  conflicts: { id: string; reason: string }[]
  onChange: (value: Evidence | null) => void
}) {
  const [e, setEvidence] = useState<Evidence>(emptyEvidence)
  function update(next: Evidence) {
    setEvidence(next)
    const parsed = evidenceSchema.safeParse(next)
    onChange(parsed.success ? parsed.data : null)
  }
  function date(value: string) {
    return value ? new Date(value).toISOString() : ''
  }
  const findings = [
    ['fee', 'Fee', ['unknown', 'free', 'paid', 'conditional']],
    [
      'access',
      'Access',
      ['unknown', 'public', 'private', 'customers', 'permit_only', 'restricted'],
    ],
    ['availability', 'Availability', ['unknown', 'unconditional', 'conditional', 'prohibited']],
    ['physicalLocation', 'Physical location', ['uncertain', 'exact']],
  ] as const
  const parsed = evidenceSchema.safeParse(e)
  return (
    <div className="evidence-fields">
      <p>
        Enter findings from inspected documents or signs. Importer classifications do not populate
        this form. Statements, descriptions and justification need 30–4000 characters.
      </p>
      <label>
        Evidence method
        <select
          value={e.method}
          onChange={(event) => update({ ...e, method: event.target.value as Evidence['method'] })}
        >
          <option value="on_site_signage">On-site signage (photo required)</option>
          <option value="authoritative_document">Authoritative document</option>
        </select>
      </label>
      <p className="muted">
        Developer test evidence is for automated tests and cannot verify or publish parking.
      </p>
      <label>
        Inspection date and time (your local timezone)
        <input
          type="datetime-local"
          required
          onChange={(event) => update({ ...e, checkedAt: date(event.target.value) })}
        />
      </label>
      <label>
        Next review date (optional)
        <input
          type="datetime-local"
          onChange={(event) =>
            update({
              ...e,
              nextReviewAt: event.target.value ? date(event.target.value) : undefined,
            })
          }
        />
      </label>
      <h4>Source references</h4>
      {e.references.map((ref, index) => (
        <fieldset key={index}>
          <legend>Reference {index + 1}</legend>
          <label>
            Kind
            <select
              value={ref.kind}
              onChange={(event) =>
                update({
                  ...e,
                  references: e.references.map((r, i) =>
                    i === index ? { ...r, kind: event.target.value as 'photo' | 'document' } : r,
                  ),
                })
              }
            >
              <option value="photo">Photo</option>
              <option value="document">Document</option>
            </select>
          </label>
          <label>
            HTTPS URL or stable URN
            <input
              value={ref.reference}
              required
              minLength={8}
              maxLength={2000}
              onChange={(event) =>
                update({
                  ...e,
                  references: e.references.map((r, i) =>
                    i === index ? { ...r, reference: event.target.value } : r,
                  ),
                })
              }
            />
          </label>
          <label>
            Description
            <textarea
              required
              minLength={30}
              maxLength={4000}
              value={ref.description}
              onChange={(event) =>
                update({
                  ...e,
                  references: e.references.map((r, i) =>
                    i === index ? { ...r, description: event.target.value } : r,
                  ),
                })
              }
            />
          </label>
        </fieldset>
      ))}
      <button
        type="button"
        className="button"
        disabled={e.references.length >= 20}
        onClick={() =>
          update({
            ...e,
            references: [...e.references, { kind: 'photo', reference: '', description: '' }],
          })
        }
      >
        Add reference
      </button>
      {findings.map(([key, label, values]) => (
        <fieldset key={key}>
          <legend>{label} evidence</legend>
          <label>
            {label} finding
            <select
              value={e[key].value}
              onChange={(event) =>
                update({ ...e, [key]: { ...e[key], value: event.target.value } })
              }
            >
              {values.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
          <label>
            {label} statement
            <textarea
              required
              minLength={30}
              maxLength={4000}
              value={e[key].statement}
              onChange={(event) =>
                update({ ...e, [key]: { ...e[key], statement: event.target.value } })
              }
            />
          </label>
          <Citations
            count={e.references.length}
            value={e[key].references}
            onChange={(references) => update({ ...e, [key]: { ...e[key], references } })}
          />
        </fieldset>
      ))}
      <fieldset>
        <legend>Restrictions observed</legend>
        <label>
          Maximum stay in minutes (blank if none documented)
          <input
            type="number"
            min="1"
            step="1"
            onChange={(event) =>
              update({
                ...e,
                restrictions: {
                  ...e.restrictions,
                  maxStayMinutes: event.target.value ? Number(event.target.value) : null,
                },
              })
            }
          />
        </label>
        <label>
          <input
            type="checkbox"
            checked={e.restrictions.parkingDiscRequired}
            onChange={(event) =>
              update({
                ...e,
                restrictions: { ...e.restrictions, parkingDiscRequired: event.target.checked },
              })
            }
          />
          Parking disc required
        </label>
        <label>
          Time conditions (one per line)
          <textarea
            onChange={(event) =>
              update({
                ...e,
                restrictions: {
                  ...e.restrictions,
                  timeConditions: event.target.value.split('\n').filter(Boolean),
                },
              })
            }
          />
        </label>
        <label>
          Vehicle conditions (one per line)
          <textarea
            onChange={(event) =>
              update({
                ...e,
                restrictions: {
                  ...e.restrictions,
                  vehicleConditions: event.target.value.split('\n').filter(Boolean),
                },
              })
            }
          />
        </label>
      </fieldset>
      <h4>Conflict resolutions</h4>
      {conflicts.length === 0 && <p>No conflicts in the current inspection.</p>}
      {conflicts.map((conflict) => {
        const resolution = e.resolutions.find((r) => r.conflictId === conflict.id)
        const set = (value: NonNullable<typeof resolution>) =>
          update({
            ...e,
            resolutions: [...e.resolutions.filter((r) => r.conflictId !== conflict.id), value],
          })
        return (
          <fieldset key={conflict.id}>
            <legend>{conflict.reason}</legend>
            <label>
              <input
                type="checkbox"
                checked={!!resolution}
                onChange={(event) =>
                  event.target.checked
                    ? set({ conflictId: conflict.id, explanation: '', references: [] })
                    : update({
                        ...e,
                        resolutions: e.resolutions.filter((r) => r.conflictId !== conflict.id),
                      })
                }
              />
              Provide an evidence-backed resolution
            </label>
            {resolution && (
              <>
                <label>
                  Resolution explanation
                  <textarea
                    required
                    minLength={30}
                    maxLength={4000}
                    value={resolution.explanation}
                    onChange={(event) => set({ ...resolution, explanation: event.target.value })}
                  />
                </label>
                <Citations
                  count={e.references.length}
                  value={resolution.references}
                  onChange={(references) => set({ ...resolution, references })}
                />
              </>
            )}
          </fieldset>
        )
      })}
      <label>
        Evidence justification
        <textarea
          required
          minLength={30}
          maxLength={4000}
          value={e.justification}
          onChange={(event) => update({ ...e, justification: event.target.value })}
        />
      </label>
      {!parsed.success && (
        <p className="validation-hint" role="status">
          {parsed.error.issues
            .slice(0, 4)
            .map((i) => `${i.path.join('.')}: ${i.message}`)
            .join(' · ')}
        </p>
      )}
    </div>
  )
}
