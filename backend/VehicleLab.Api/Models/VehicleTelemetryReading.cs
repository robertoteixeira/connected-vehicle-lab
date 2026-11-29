namespace VehicleLab.Api.Models;

public sealed record VehicleTelemetryReading(
    string DeviceId,
    double SpeedKph,
    DateTimeOffset ReceivedAt);
