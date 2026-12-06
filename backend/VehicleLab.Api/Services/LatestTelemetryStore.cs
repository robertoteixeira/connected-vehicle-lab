using System.Globalization;
using Microsoft.Data.Sqlite;
using VehicleLab.Api.Models;

namespace VehicleLab.Api.Services;

public sealed class LatestTelemetryStore
{
    private readonly string connectionString;

    public LatestTelemetryStore(IHostEnvironment environment)
    {
        var dataDirectory = Path.Combine(environment.ContentRootPath, "telemetry-data");
        Directory.CreateDirectory(dataDirectory);

        connectionString = new SqliteConnectionStringBuilder
        {
            DataSource = Path.Combine(dataDirectory, "telemetry-db")
        }.ToString();

        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            CREATE TABLE IF NOT EXISTS latest_telemetry (
                device_id TEXT NOT NULL PRIMARY KEY,
                speed_kph REAL NOT NULL,
                headlights_on INTEGER,
                received_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS telemetry_history (
                partition_id TEXT NOT NULL,
                sequence_number INTEGER NOT NULL,
                device_id TEXT NOT NULL,
                speed_kph REAL NOT NULL,
                headlights_on INTEGER,
                received_at TEXT NOT NULL,
                PRIMARY KEY (partition_id, sequence_number)
            );
            """;
        command.ExecuteNonQuery();
    }

    public void Update(VehicleTelemetryReading reading)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO latest_telemetry (device_id, speed_kph, headlights_on, received_at)
            VALUES ($deviceId, $speedKph, $headlightsOn, $receivedAt)
            ON CONFLICT(device_id) DO UPDATE SET
                speed_kph = excluded.speed_kph,
                headlights_on = excluded.headlights_on,
                received_at = excluded.received_at;
            """;
        command.Parameters.AddWithValue("$deviceId", reading.DeviceId);
        command.Parameters.AddWithValue("$speedKph", reading.SpeedKph);
        command.Parameters.AddWithValue("$headlightsOn", (object?)reading.HeadlightsOn ?? DBNull.Value);
        command.Parameters.AddWithValue(
            "$receivedAt", reading.ReceivedAt.ToString("O", CultureInfo.InvariantCulture));
        command.ExecuteNonQuery();
    }

    public VehicleTelemetryReading? GetLatest(string deviceId)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT device_id, speed_kph, headlights_on, received_at
            FROM latest_telemetry
            WHERE device_id = $deviceId;
            """;
        command.Parameters.AddWithValue("$deviceId", deviceId);

        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return null;
        }

        return new VehicleTelemetryReading(
            reader.GetString(0),
            reader.GetDouble(1),
            reader.IsDBNull(2) ? null : reader.GetBoolean(2),
            DateTimeOffset.ParseExact(reader.GetString(3), "O", CultureInfo.InvariantCulture)
        );
    }
}
