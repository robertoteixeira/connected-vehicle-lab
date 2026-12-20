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
            CREATE TABLE IF NOT EXISTS vehicle_profiles (
                device_id TEXT NOT NULL PRIMARY KEY,
                display_name TEXT NOT NULL
            );
            """;
        command.ExecuteNonQuery();
    }

    public void Update(VehicleTelemetryReading reading, string partitionId, long sequenceNumber)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var transaction = connection.BeginTransaction();
        using var command = connection.CreateCommand();
        command.Transaction = transaction;
        const string upsertLatestSql = """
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

        command.CommandText = """
            INSERT INTO telemetry_history (
                partition_id, sequence_number, device_id, speed_kph, headlights_on, received_at
            )
            VALUES (
                $partitionId, $sequenceNumber, $deviceId, $speedKph, $headlightsOn, $receivedAt
            )
            ON CONFLICT(partition_id, sequence_number) DO NOTHING;
            """;
        command.Parameters.AddWithValue("$partitionId", partitionId);
        command.Parameters.AddWithValue("$sequenceNumber", sequenceNumber);

        if (command.ExecuteNonQuery() == 0)
        {
            return;
        }

        command.Parameters.RemoveAt("$partitionId");
        command.Parameters.RemoveAt("$sequenceNumber");
        command.CommandText = upsertLatestSql;
        command.ExecuteNonQuery();
        transaction.Commit();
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

    public IReadOnlyList<VehicleTelemetryReading> GetRecent(string deviceId)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT device_id, speed_kph, headlights_on, received_at
            FROM telemetry_history
            WHERE device_id = $deviceId
            ORDER BY received_at DESC, partition_id, sequence_number DESC
            LIMIT 20;
            """;
        command.Parameters.AddWithValue("$deviceId", deviceId);

        using var reader = command.ExecuteReader();
        var readings = new List<VehicleTelemetryReading>();

        while (reader.Read())
        {
            readings.Add(new VehicleTelemetryReading(
                reader.GetString(0),
                reader.GetDouble(1),
                reader.IsDBNull(2) ? null : reader.GetBoolean(2),
                DateTimeOffset.ParseExact(reader.GetString(3), "O", CultureInfo.InvariantCulture)
            ));
        }

        return readings;
    }

    public IReadOnlyList<string> GetDeviceIds()
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT device_id
            FROM latest_telemetry
            ORDER BY device_id;
            """;

        using var reader = command.ExecuteReader();
        var deviceIds = new List<string>();

        while (reader.Read())
        {
            deviceIds.Add(reader.GetString(0));
        }

        return deviceIds;
    }

    public IReadOnlyList<VehicleProfile> GetVehicleProfiles()
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT latest.device_id, profile.display_name
            FROM latest_telemetry AS latest
            LEFT JOIN vehicle_profiles AS profile ON profile.device_id = latest.device_id
            ORDER BY latest.device_id;
            """;

        using var reader = command.ExecuteReader();
        var profiles = new List<VehicleProfile>();
        while (reader.Read())
        {
            profiles.Add(new VehicleProfile(reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetString(1)));
        }

        return profiles;
    }

    public VehicleProfile? GetVehicleProfile(string deviceId)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            SELECT latest.device_id, profile.display_name
            FROM latest_telemetry AS latest
            LEFT JOIN vehicle_profiles AS profile ON profile.device_id = latest.device_id
            WHERE latest.device_id = $deviceId;
            """;
        command.Parameters.AddWithValue("$deviceId", deviceId);

        using var reader = command.ExecuteReader();
        if (!reader.Read())
        {
            return null;
        }

        return new VehicleProfile(reader.GetString(0), reader.IsDBNull(1) ? null : reader.GetString(1));
    }

    public bool SetVehicleDisplayName(string deviceId, string displayName)
    {
        using var connection = new SqliteConnection(connectionString);
        connection.Open();

        using var command = connection.CreateCommand();
        command.CommandText = """
            INSERT INTO vehicle_profiles (device_id, display_name)
            SELECT device_id, $displayName
            FROM latest_telemetry
            WHERE device_id = $deviceId
            ON CONFLICT(device_id) DO UPDATE SET display_name = excluded.display_name;
            """;
        command.Parameters.AddWithValue("$deviceId", deviceId);
        command.Parameters.AddWithValue("$displayName", displayName);

        return command.ExecuteNonQuery() > 0;
    }
}
