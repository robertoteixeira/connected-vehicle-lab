using VehicleLab.Api.Services;

var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSingleton<LatestTelemetryStore>();
builder.Services.AddHostedService<TelemetryConsumer>();
var app = builder.Build();

app.MapGet("/health", () => Results.Ok(new
{
    status = "ok"
}));

app.MapGet(
    "/vehicles/{deviceId}/telemetry/latest",
    (string deviceId, LatestTelemetryStore telemetryStore) =>
    {
        var reading = telemetryStore.GetLatest(deviceId);

        if (reading is null)
        {
            return Results.NotFound();
        }

        return Results.Ok(reading);
    });

app.MapGet(
    "/vehicles/{deviceId}/telemetry/history",
    (string deviceId, LatestTelemetryStore telemetryStore) =>
        Results.Ok(telemetryStore.GetRecent(deviceId)));

app.MapGet(
    "/vehicles",
    (LatestTelemetryStore telemetryStore) =>
        Results.Ok(telemetryStore.GetDeviceIds()));

app.MapGet(
    "/vehicles/{deviceId}/profile",
    (string deviceId, LatestTelemetryStore telemetryStore) =>
    {
        var profile = telemetryStore.GetVehicleProfile(deviceId);
        if (profile is not { } vehicle)
        {
            return Results.NotFound();
        }

        return Results.Ok(new
        {
            deviceId = vehicle.DeviceId,
            displayName = vehicle.DisplayName
        });
    });

app.MapPut(
    "/vehicles/{deviceId}/profile",
    (string deviceId, VehicleProfileRequest request, LatestTelemetryStore telemetryStore) =>
    {
        var displayName = request.DisplayName?.Trim();
        if (string.IsNullOrEmpty(displayName) || displayName.Length > 80)
        {
            return Results.BadRequest(new
            {
                error = "Display name must be between 1 and 80 characters."
            });
        }

        if (!telemetryStore.SetVehicleDisplayName(deviceId, displayName))
        {
            return Results.NotFound();
        }

        return Results.Ok(new { deviceId, displayName });
    });

app.Run();

internal sealed record VehicleProfileRequest(string? DisplayName);
