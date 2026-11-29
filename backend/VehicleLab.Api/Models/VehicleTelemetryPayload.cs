using System.Text.Json.Serialization;

namespace VehicleLab.Api.Models;

public sealed class VehicleTelemetryPayload
{
    [JsonPropertyName("speedKph")]
    public required double SpeedKph { get; init; }

    [JsonPropertyName("headlightsOn")]
    public bool? HeadlightsOn { get; init; }
}
