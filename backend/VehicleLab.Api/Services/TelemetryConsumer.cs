using Azure.Messaging.EventHubs.Consumer;
using System.Text.Json;
using VehicleLab.Api.Models;

namespace VehicleLab.Api.Services;

public sealed class TelemetryConsumer : BackgroundService
{
    private readonly IConfiguration configuration;
    private readonly ILogger<TelemetryConsumer> logger;
    private readonly LatestTelemetryStore telemetryStore;

    public TelemetryConsumer(IConfiguration configuration, ILogger<TelemetryConsumer> logger, LatestTelemetryStore telemetryStore)
    {
        this.configuration = configuration;
        this.logger = logger;
        this.telemetryStore = telemetryStore;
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
                if (!received.Data.SystemProperties.TryGetValue(
                    "iothub-connection-device-id",
                    out var deviceIdValue) ||
                    deviceIdValue is not string deviceId ||
                    string.IsNullOrWhiteSpace(deviceId))
                {
                    logger.LogWarning("Ignoring telemetry without a device identity");
                    continue;
                }

                VehicleTelemetryPayload? payload;

                try
                {
                    payload = JsonSerializer.Deserialize<VehicleTelemetryPayload>(received.Data.EventBody.ToString());
                }
                catch (JsonException)
                {
                    logger.LogWarning("Ignoring malformed telemetry JSON");
                    continue;
                }

                if (payload is null || !double.IsFinite(payload.SpeedKph) || payload.SpeedKph < 0 || payload.SpeedKph > 180)
                {
                    logger.LogWarning("Ignoring invalid telemetry speed");
                    continue;
                }

                var reading = new VehicleTelemetryReading(
                    deviceId,
                    payload.SpeedKph,
                    payload.HeadlightsOn,
                    DateTimeOffset.UtcNow
                );
                telemetryStore.Update(
                    reading,
                    received.Partition.PartitionId,
                    received.Data.SequenceNumber);

                logger.LogInformation(
                    "Valid telemetry received: device={DeviceId}, speed={SpeedKph} km/h, headlights={Headlights}, partition={PartitionId}, sequence={SequenceNumber}",
                    deviceId,
                    payload.SpeedKph,
                    payload.HeadlightsOn switch
                    {
                        true => "ON",
                        false => "OFF",
                        null => "UNKNOWN"
                    },
                    received.Partition.PartitionId,
                    received.Data.SequenceNumber);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
            logger.LogInformation("Azure telemetry consumer stopped");
        }
    }
}
