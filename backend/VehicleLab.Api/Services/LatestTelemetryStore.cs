using System.Collections.Concurrent;
using VehicleLab.Api.Models;

namespace VehicleLab.Api.Services;

public sealed class LatestTelemetryStore
{
    private readonly ConcurrentDictionary<string, VehicleTelemetryReading> readings = new(StringComparer.Ordinal);

    public void Update(VehicleTelemetryReading reading)
    {
        readings[reading.DeviceId] = reading;
    }

    public VehicleTelemetryReading? GetLatest(string deviceId)
    {
        return readings.TryGetValue(deviceId, out var reading) ? reading : null;
    }
}
