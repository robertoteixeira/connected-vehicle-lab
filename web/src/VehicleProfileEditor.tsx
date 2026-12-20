import { useEffect, useState } from 'react'

export type VehicleProfile = {
  deviceId: string
  displayName: string | null
}

export default function VehicleProfileEditor({
  deviceId,
  onSaved,
}: {
  deviceId: string
  onSaved: (profile: VehicleProfile) => void
}) {
  const [profile, setProfile] = useState<VehicleProfile | null>(null)
  const [draftName, setDraftName] = useState('')
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const profileUrl = `/vehicles/${encodeURIComponent(deviceId)}/profile`

  useEffect(() => {
    const controller = new AbortController()

    async function loadProfile() {
      try {
        const response = await fetch(profileUrl, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(
            response.status === 404
              ? 'This device has no saved telemetry.'
              : `HTTP ${response.status}`,
          )
        }

        const result: VehicleProfile = await response.json()
        if (!controller.signal.aborted) {
          setProfile(result)
          setDraftName(result.displayName ?? '')
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : 'Request failed')
        }
      }
    }

    void loadProfile()
    return () => controller.abort()
  }, [profileUrl])

  const displayName = draftName.trim()
  const canSave = Boolean(displayName) && displayName.length <= 80 && !saving

  async function saveName() {
    setSaving(true)
    setSaveError('')
    setSaved(false)

    try {
      const response = await fetch(profileUrl, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ displayName }),
      })
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const result: VehicleProfile = await response.json()
      setProfile(result)
      setDraftName(result.displayName ?? '')
      setSaved(true)
      onSaved(result)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Request failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel vehicle-profile" aria-labelledby="vehicle-profile-heading">
      <h2 id="vehicle-profile-heading">{profile?.displayName ?? deviceId}</h2>
      {profile?.displayName && <p className="profile-device-id">{deviceId}</p>}

      {loadError && (
        <p className="error" role="alert">
          Could not load vehicle profile. {loadError}
        </p>
      )}
      {!profile && !loadError && <p role="status">Loading vehicle profile…</p>}
      {profile && (
        <form
          className="device-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (canSave) {
              void saveName()
            }
          }}
        >
          <div>
            <label htmlFor="display-name">Display name</label>
            <input
              id="display-name"
              value={draftName}
              maxLength={80}
              disabled={saving}
              onChange={(event) => {
                setDraftName(event.target.value)
                setSaveError('')
                setSaved(false)
              }}
            />
          </div>
          <button className="primary-button" type="submit" disabled={!canSave}>
            {saving ? 'Saving…' : 'Save name'}
          </button>
        </form>
      )}
      {saveError && (
        <p className="error" role="alert">
          Could not save the name. {saveError}
        </p>
      )}
      {saved && <p role="status">Name saved.</p>}
    </section>
  )
}
