import { useState, useEffect } from 'react'
import VehicleProfileEditor, { type VehicleProfile } from './VehicleProfileEditor'

type Reading = {
  deviceId: string
  speedKph: number
  headlightsOn: boolean | null
  receivedAt: string
}

const deviceStorageKey = 'vehicle-lab.device-id'

function App() {
  const [readings, setReadings] = useState<Reading[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [deviceId, setDeviceId] = useState(
    () => localStorage.getItem(deviceStorageKey) || 'VEH-547A6DCA4B70',
  )
  const [fleetProfiles, setFleetProfiles] = useState<VehicleProfile[]>([])
  const [deviceListError, setDeviceListError] = useState('')
  const [fleetSearch, setFleetSearch] = useState('')
  const [loadedDeviceId, setLoadedDeviceId] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadFleetProfiles() {
      try {
        const response = await fetch('/vehicles/profiles', { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const profiles: VehicleProfile[] = await response.json()
        if (!controller.signal.aborted) {
          setFleetProfiles((current) => {
            const profilesById = new Map(profiles.map((profile) => [profile.deviceId, profile]))
            for (const profile of current) {
              profilesById.set(profile.deviceId, profile)
            }
            return Array.from(profilesById.values())
          })
        }
      } catch {
        if (!controller.signal.aborted) {
          setDeviceListError('Could not load the fleet. You can still enter a device ID.')
        }
      }
    }

    void loadFleetProfiles()
    return () => controller.abort()
  }, [])

  async function loadHistory(selectedId: string) {
    const requestedDeviceId = selectedId.trim()

    setLoadedDeviceId(requestedDeviceId)
    setLoading(true)
    setError('')

    try {
      localStorage.setItem(deviceStorageKey, requestedDeviceId)

      const response = await fetch(
        `/vehicles/${encodeURIComponent(requestedDeviceId)}/telemetry/history`,
      )
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`)
      }

      const history: Reading[] = await response.json()
      setReadings(history)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Request failed')
    } finally {
      setLoading(false)
    }
  }

  const searchTerm = fleetSearch.trim().toLowerCase()
  const matchingDevices = fleetProfiles.filter(
    ({ deviceId, displayName }) =>
      deviceId.toLowerCase().includes(searchTerm) ||
      displayName?.toLowerCase().includes(searchTerm),
  )
  const latestReading = readings?.[0]
  const chartReadings = readings?.slice().reverse() ?? []

  return (
    <div className="dashboard">
      <aside className="sidebar" aria-labelledby="fleet-heading">
        <a className="brand" href="/" aria-label="Vehicle Lab home">
          <span className="brand-mark" aria-hidden="true">
            VL
          </span>
          Vehicle Lab
        </a>
        <h2 id="fleet-heading">Fleet</h2>
        <label htmlFor="fleet-search">Search devices</label>
        <input
          id="fleet-search"
          type="search"
          placeholder="Filter by name or device ID"
          value={fleetSearch}
          onChange={(event) => setFleetSearch(event.target.value)}
        />

        {fleetProfiles.length > 0 && matchingDevices.length === 0 && (
          <p className="sidebar-message">No devices match your search.</p>
        )}
        {deviceListError && (
          <p className="sidebar-message" role="status">
            {deviceListError}
          </p>
        )}

        <ul className="fleet-list">
          {matchingDevices.map(({ deviceId: id, displayName }) => (
            <li key={id}>
              <button
                type="button"
                className="fleet-device"
                aria-pressed={id === deviceId.trim()}
                disabled={loading}
                onClick={() => {
                  setDeviceId(id)
                  setReadings(null)
                  void loadHistory(id)
                }}
              >
                <span className="device-marker" aria-hidden="true" />
                <span className="fleet-device-label">
                  <span>{displayName ?? id}</span>
                  {displayName && <span className="fleet-device-id">{id}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <main className="workspace">
        <header className="workspace-header">
          <h1>Vehicle telemetry</h1>
          <form
            className="device-form"
            onSubmit={(event) => {
              event.preventDefault()
              if (!loading && deviceId.trim()) {
                void loadHistory(deviceId)
              }
            }}
          >
            <div>
              <label htmlFor="device-id">Device ID</label>
              <input
                id="device-id"
                list="known-devices"
                value={deviceId}
                disabled={loading}
                onChange={(event) => {
                  setDeviceId(event.target.value)
                  setLoadedDeviceId('')
                  setReadings(null)
                  setError('')
                }}
                type="text"
              />
              <datalist id="known-devices">
                {fleetProfiles.map(({ deviceId: id }) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </div>
            <button className="primary-button" type="submit" disabled={loading || !deviceId.trim()}>
              {loading ? 'Loading…' : 'Load history'}
            </button>
          </form>
        </header>

        {error && (
          <p className="panel notice error" role="alert">
            Could not load history. {error}
          </p>
        )}
        {loading && (
          <p className="panel notice" role="status">
            Loading vehicle history…
          </p>
        )}
        {!loading && !error && readings === null && (
          <p className="panel notice">
            Select a fleet vehicle or enter a device ID to view telemetry.
          </p>
        )}
        {!loading && !error && readings?.length === 0 && (
          <p className="panel notice" role="status">
            No readings yet for this vehicle.
          </p>
        )}

        {loadedDeviceId && (
          <VehicleProfileEditor
            key={loadedDeviceId}
            deviceId={loadedDeviceId}
            onSaved={(savedProfile) => {
              setFleetProfiles((current) =>
                current.some((profile) => profile.deviceId === savedProfile.deviceId)
                  ? current.map((profile) =>
                      profile.deviceId === savedProfile.deviceId ? savedProfile : profile,
                    )
                  : [...current, savedProfile],
              )
            }}
          />
        )}

        {latestReading && (
          <section aria-labelledby="latest-reading">
            <h2 id="latest-reading">Latest saved reading</h2>
            <dl className="metrics">
              <div className="panel metric">
                <dt>Speed</dt>
                <dd>
                  {latestReading.speedKph} <span>km/h</span>
                </dd>
              </div>
              <div className="panel metric">
                <dt>Headlights</dt>
                <dd>{formatHeadlights(latestReading.headlightsOn)}</dd>
              </div>
              <div className="panel metric">
                <dt>Received</dt>
                <dd className="metric-time">
                  <time dateTime={latestReading.receivedAt}>
                    {new Date(latestReading.receivedAt).toLocaleString()}
                  </time>
                </dd>
              </div>
            </dl>
          </section>
        )}

        {readings && readings.length > 0 && (
          <>
            <section className="panel chart-panel" aria-labelledby="speed-history">
              <div className="panel-heading">
                <h2 id="speed-history">Speed history</h2>
                <span>km/h</span>
              </div>
              <div className="chart" aria-hidden="true">
                <div className="chart-scale">
                  <span>180</span>
                  <span>120</span>
                  <span>60</span>
                  <span>0</span>
                </div>
                <div className="chart-bars">
                  {chartReadings.map((reading) => (
                    <div
                      className="chart-bar"
                      key={reading.receivedAt}
                      title={`${new Date(reading.receivedAt).toLocaleString()} · ${reading.speedKph} km/h`}
                      style={{ height: `${(reading.speedKph / 180) * 100}%` }}
                    />
                  ))}
                </div>
                <div className="chart-order">
                  <span>Oldest</span>
                  <span>Newest</span>
                </div>
              </div>
            </section>

            <section className="panel history-panel" aria-labelledby="history-heading">
              <div className="panel-heading">
                <h2 id="history-heading">Reading history</h2>
                <span>
                  {readings.length} {readings.length === 1 ? 'reading' : 'readings'}
                </span>
              </div>
              <div className="table-scroll">
                <table aria-labelledby="history-heading">
                  <thead>
                    <tr>
                      <th scope="col">Received</th>
                      <th scope="col">Speed (km/h)</th>
                      <th scope="col">Headlights</th>
                    </tr>
                  </thead>
                  <tbody>
                    {readings.map((reading) => (
                      <tr key={reading.receivedAt}>
                        <td>
                          <time dateTime={reading.receivedAt}>
                            {new Date(reading.receivedAt).toLocaleString()}
                          </time>
                        </td>
                        <td>{reading.speedKph}</td>
                        <td>{formatHeadlights(reading.headlightsOn)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  )
}

function formatHeadlights(headlightsOn: boolean | null) {
  if (headlightsOn === null) {
    return 'Unknown'
  }

  return headlightsOn ? 'On' : 'Off'
}

export default App
