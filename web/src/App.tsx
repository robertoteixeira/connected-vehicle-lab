import { useState } from 'react'

type Reading = {
  deviceId: string
  speedKph: number
  headlightsOn: boolean | null
  receivedAt: string
}

const deviceId = 'VEH-547A6DCA4B70'

function App() {
  const [readings, setReadings] = useState<Reading[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function loadHistory() {
    setLoading(true)
    setError('')

    try {
      const response = await fetch(`/vehicles/${deviceId}/telemetry/history`)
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

  return (
    <main>
      <h1>Vehicle telemetry</h1>
      <p>(deviceId)</p>

      <button type="button" onClick={loadHistory} disabled={loading}>
        {loading ? 'Loading...' : 'Load history'}
      </button>

      {error && <p role="alert">Could not load history. {error}</p>}
      {readings?.length === 0 && <p>No readings yet.</p>}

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
                <td>{new Date(reading.receivedAt).toLocaleDateString()}</td>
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
