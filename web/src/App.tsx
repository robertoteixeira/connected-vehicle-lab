import { useState } from 'react'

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

  async function loadHistory() {
    setLoading(true)
    setError('')

    try {
      const requestedDeviceId = deviceId.trim()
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

  const latestReading = readings?.[0]

  return (
    <main>
      <h1>Vehicle telemetry</h1>

      <label htmlFor="device-id">Device ID</label>
      <input
        id="device-id"
        value={deviceId}
        disabled={loading}
        onChange={(event) => {
          setDeviceId(event.target.value)
          setReadings(null)
          setError('')
        }}
        type="text"
      />

      <button type="button" onClick={loadHistory} disabled={loading || !deviceId.trim()}>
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
