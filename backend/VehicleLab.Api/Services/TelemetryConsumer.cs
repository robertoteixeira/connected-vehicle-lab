using Azure.Messaging.EventHubs.Consumer;
using System.Text.Json;
using VehicleLab.Api.Models;

namespace VehicleLab.Api.Services;

public sealed class TelemetryConsumer : BackgroundService
{
    private readonly IConfiguration configuration;
    private readonly ILogger<TelemetryConsumer> logger;

    public TelemetryConsumer(IConfiguration configuration, ILogger<TelemetryConsumer> logger)
    {
        this.configuration = configuration;
        this.logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var connectionString = configuration["IoTHub:EventHubConnectionString"];

        if (string.IsNullOrWhiteSpace(connectionString))
        {
            throw new InvalidOperationException("Missing IoTHub:EventHubConnectionString configuration");
        }

        await using var consumer = new EventHubConsumerClient(
            EventHubConsumerClient.DefaultConsumerGroupName,
            connectionString
        );

        logger.LogInformation("Starting Azure telemetry consumer");

        try
        {
            await foreach (var received in consumer.ReadEventsAsync(
                startReadingAtEarliestEvent: false,
                cancellationToken: stoppingToken))
            {
                VehicleTelemetryPayload? payload;

                try
                {
                    payload = JsonSerializer.Deserialize<VehicleTelemetryPayload>(received.Data.EventBody.ToString());
                }
                catch
                {
                    logger.LogWarning("Ignoring malformed telemetry JSON");
                    continue;
                }

                if (payload is null || !double.IsFinite(payload.SpeedKph) || payload.SpeedKph < 0 || payload.SpeedKph > 180)
                {
                    logger.LogWarning("Ignoring invalid telemetry speed");
                    continue;
                }

                logger.LogInformation("Valid telemetry received: speed={SpeedKph} km/h", payload.SpeedKph);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("Azure telemetry consumer stopped");
        }
    }
}
