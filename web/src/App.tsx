import { useState, useEffect } from 'react'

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
  const [deviceIds, setDeviceIds] = useState<string[]>([])
  const [deviceListError, setDeviceListError] = useState('')
  const [fleetSearch, setFleetSearch] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function loadDeviceIds() {
      try {
        const response = await fetch('/vehicles', { signal: controller.signal })
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`)
        }

        const ids: string[] = await response.json()
        setDeviceIds(ids)
      } catch {
        if (!controller.signal.aborted) {
          setDeviceListError('Could not load device suggestions. You can still enter an ID.')
        }
      }
    }

    void loadDeviceIds()
    return () => controller.abort()
  }, [])

  async function loadHistory(selectedId: string) {
    const requestedDeviceId = selectedId.trim()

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
  const matchingDevices = deviceIds.filter((id) => id.toLowerCase().includes(searchTerm))
  const latestReading = readings?.[0]
  const chartReadings = readings?.slice().reverse() ?? []

  return (
    <main>
      <h1>Vehicle telemetry</h1>

      <section aria-labelledby="fleet-heading">
        <h2 id="fleet-heading">Fleet</h2>
        <label htmlFor="fleet-search">Search devices</label>
        <input
          id="fleet-search"
          type="search"
          value={fleetSearch}
          onChange={(event) => setFleetSearch(event.target.value)}
        />

        {deviceIds.length > 0 && matchingDevices.length == 0 && (
          <p>No devices match your search.</p>
        )}

        <ul>
          {matchingDevices.map((id) => (
            <li key={id}>
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setDeviceId(id)
                  setReadings(null)
                  void loadHistory(id)
                }}
              >
                {id}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <label htmlFor="device-id">Device ID</label>
      <input
        id="device-id"
        list="known-devices"
        value={deviceId}
        disabled={loading}
        onChange={(event) => {
          setDeviceId(event.target.value)
          setReadings(null)
          setError('')
        }}
        type="text"
      />

      <datalist id="known-devices">
        {deviceIds.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>

      {deviceListError && <p role="status">{deviceListError}</p>}

      <button
        type="button"
        onClick={() => void loadHistory(deviceId)}
        disabled={loading || !deviceId.trim()}
      >
        {loading ? 'Loading...' : 'Load history'}
      </button>

      {error && <p role="alert">Could not load history. {error}</p>}
      {readings?.length === 0 && <p>No readings yet.</p>}

      {latestReading && (
        <section aria-labelledby="latest-reading">
          <h2 id="latest-reading">Latest saved reading</h2>
          <dl>
            <dt>Speed</dt>
            <dd>{latestReading.speedKph} km/h</dd>
            <dt>Headlights</dt>
            <dd>
              {latestReading.headlightsOn === null
                ? 'Unknown'
                : latestReading.headlightsOn
                  ? 'On'
                  : 'Off'}
            </dd>
            <dt>Received</dt>
            <dd>{new Date(latestReading.receivedAt).toLocaleDateString()}</dd>
          </dl>
        </section>
      )}

      {chartReadings.length > 0 && (
        <section aria-labelledby="speed-history">
          <h2 id="speed-history">Speed history</h2>
          <p>0–180 km/h · oldest to newest</p>
          <div
            aria-hidden="true"
            style={{ display: 'flex', alignItems: 'end', gap: 4, height: 120 }}
          >
            {chartReadings.map((reading) => (
              <div
                key={reading.receivedAt}
                title={`${new Date(reading.receivedAt).toLocaleString()} · ${reading.speedKph} km/h`}
                style={{
                  flex: 1,
                  height: `${(reading.speedKph / 180) * 100}%`,
                  minHeight: 1,
                  backgroundColor: 'var(--accent)',
                }}
              />
            ))}
          </div>
        </section>
      )}

      {readings && readings.length > 0 && (
        <table>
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
                <td>{new Date(reading.receivedAt).toLocaleString()}</td>
                <td>{reading.speedKph}</td>
                <td>
                  {reading.headlightsOn === null ? 'Unknown' : reading.headlightsOn ? 'On' : 'Off'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  )
}

export default App
