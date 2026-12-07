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

app.Run();
