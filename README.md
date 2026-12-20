# Connected Vehicle Lab

A connected-device portfolio project built with ESP32 firmware and **Vehicle Lab**, a native SwiftUI and CoreBluetooth iOS app. Physical controls drive a simulated vehicle; its state appears on an OLED and streams to the app over BLE. The app also reads device identity and configures the ESP32's Wi-Fi connection.

Values are simulated. This project does not interface with a real vehicle or CAN bus. Wi-Fi provisioning works locally, and the ESP32 publishes speed telemetry to Azure IoT Hub. The ASP.NET Core backend consumes and validates cloud telemetry and exposes the latest reading per device through HTTP. The iOS app retrieves cloud telemetry through a manual refresh view, independently of BLE.

## System overview

```text
Buttons and throttle potentiometer
                |
                v
ESP32: inputs and vehicle simulation ---> SSD1306 OLED
                |
                v
         BLE GATT server <------------> Vehicle Lab on iPhone
                |                       - Vehicle telemetry
                |                       - Device identity
                |                       - Wi-Fi provisioning and results
                v
     Wi-Fi connection attempt
     (queued request, 15-second deadline)
```

BLE carries the current app-to-device communication. Joining Wi-Fi does not yet transmit telemetry to a backend. Serial output provides startup, input-change, and connectivity diagnostics; periodic serial vehicle telemetry is currently disabled.

## Firmware

C++ firmware built with the Arduino framework and PlatformIO for an ESP32 `esp32dev` board.

- Debounced ignition, brake, and headlight buttons.
- Sixteen-sample averaging and a deadband for the analog throttle input.
- Throttle-based RPM and target speed; elapsed-time acceleration, coasting deceleration, and braking affect speed.
- A 128×64 SSD1306 OLED refreshed every 100 ms, plus an I2C scan at startup.
- Vehicle telemetry checked every 500 ms, with BLE notifications only when the serialized payload changes.
- BLE services for vehicle state, device identity, Wi-Fi credentials, and provisioning status.
- Wi-Fi requests passed from the BLE callback to the main loop through a one-slot FreeRTOS queue. A newer request replaces a queued request; connection attempts run in the main loop rather than the BLE write callback.
- Explicit provisioning states and a 15-second Wi-Fi attempt deadline.
- A separate BLE request-result characteristic reports whether each credential write was accepted into the queue or rejected before an attempt starts.
- BLE advertising restarted after disconnection.

The simulation uses 800 idle RPM, 6000 maximum RPM, and a maximum target speed of 180 km/h. Turning ignition off resets speed and RPM to zero; throttle and headlight state are retained.

### Hardware and wiring

| Component | ESP32 connection |
| --- | --- |
| Ignition button | GPIO 27 |
| Brake button | GPIO 26 |
| Headlight button | GPIO 25 |
| Throttle potentiometer wiper | GPIO 34 |
| OLED SDA | GPIO 21 |
| OLED SCL | GPIO 22 |
| OLED I2C address | `0x3C` |

Use a common ground. Buttons use pull-up inputs, so connect each button between its GPIO and GND; a press reads LOW. Connect the potentiometer's outer terminals to 3.3 V and GND, keeping its output in the ESP32's 3.3 V range. Power the OLED according to its module specifications.

### Build and run

Install PlatformIO Core or its VS Code extension:

```sh
git clone https://github.com/robertoteixeira/connected-vehicle-lab.git
cd connected-vehicle-lab/firmware
pio run
pio run --target upload
pio device monitor --baud 115200
```

Adafruit GFX and Adafruit SSD1306 dependencies are declared in `firmware/platformio.ini`. Specify the upload/monitor port if automatic detection fails.

## iOS app — Vehicle Lab

Cloud access is being added incrementally. `CloudTelemetry` models speed, optional headlights, device identity, and the backend receipt timestamp. `VehicleAPIClient` fetches the latest-reading endpoint, handles HTTP errors, and decodes ISO 8601 timestamps with or without fractional seconds. Local-network usage text and the local ATS exception support development against a `.local` backend hostname over HTTP. In-app fetching and display of speed, headlights, and the backend receipt timestamp have been verified on an iPhone. The cloud section accepts a backend base URL and device ID, and distinguishes missing readings from other request failures. Refresh reads the cached backend sample; it does not trigger device sampling. Start the development backend on `http://0.0.0.0:5050`, then enter the Mac's actual `.local` hostname and port in the app. The phone must be on the same local network and allow Vehicle Lab local-network access. The displayed sample age updates every second without making network requests. A sample at least 90 seconds old is marked old and prompts a refresh; this does not establish whether the device is offline. Timestamps more than five seconds ahead of the phone show a clock warning. Age uses backend processing time and assumes reasonably synchronized backend/phone clocks. The backend address and device ID are persisted locally using `@AppStorage`/UserDefaults. Readings, loading state, and request errors remain transient; reopening the app requires a refresh to display telemetry.

A native **SwiftUI + CoreBluetooth** app targeting **iOS 17.6 and later**.

- Scans for the vehicle service UUID and lists nearby matching devices for selection, including signal strength and a short peripheral identifier. Saves the selected peripheral UUID in `UserDefaults` and reconnects when that device is rediscovered, including after app relaunch.
- Offers **Choose another vehicle** while connected or connecting, clearing the selection and returning to the picker after disconnection.
- Reads device identity and shows vehicle readings after the first valid telemetry payload arrives.
- Explains Bluetooth availability, including disabled Bluetooth and denied access.
- Cancels pending BLE connection attempts after 15 seconds and schedules a scan retry after 2 seconds on failure or disconnection. Recovery is intended for foreground use.
- Rejects malformed or duplicate telemetry and identity fields, invalid booleans, non-finite numbers, and out-of-range telemetry values.
- Provides a manual Wi-Fi form with shared validation for UTF-8 byte lengths, separator compatibility, and embedded null characters.
- Distinguishes a BLE write acknowledgment from the ESP32's Wi-Fi provisioning result.
- Subscribes to request-result notifications before allowing provisioning. Device rejection releases the pending request and displays an error; a later BLE acknowledgment does not overwrite that rejection.
- Keeps provisioning pending until a result, write error, or disconnection. If no result arrives within 25 seconds after acknowledgment, reads the device's current status over BLE. If the result is still pending after another 5 seconds, reconnects to the selected vehicle.
- If a BLE write acknowledgment takes more than 10 seconds, reconnects to the selected vehicle. Sending credentials again requires a new submission.
- Uses main-actor-isolated observable state and cancellable tasks for connection and provisioning-result deadlines. Telemetry and provisioning have dedicated SwiftUI views.

Wi-Fi status describes the last provisioning attempt. A successful attempt is not continuous monitoring of the device's Wi-Fi connection.

### Build and run

1. Open `ios/ConnectedVehicle/ConnectedVehicle.xcodeproj` in Xcode.
2. Select the `ConnectedVehicle` app target and choose your development team under **Signing & Capabilities** for device installation.
3. Select a physical iPhone running iOS 17.6 or later and the `ConnectedVehicle` scheme.
4. Build and run with **⌘R**, then allow Bluetooth access when prompted.
5. Keep the ESP32 powered nearby and tap its entry under **Nearby vehicles** on first use. Selection happens in the app; no manual selection in iPhone Bluetooth Settings is required. Later launches reconnect when the saved peripheral is rediscovered. **Choose another vehicle** clears the saved selection.

Use a physical iPhone to validate BLE communication with the ESP32. The simulator can run model tests and SwiftUI previews without the board.

### Tests

`ConnectedVehicleTests.swift` contains **17 XCTest test methods** covering telemetry parsing, device identity parsing, malformed and duplicate fields, boolean and numeric validation, and Wi-Fi credential validation, including UTF-8 byte limits and null-character rejection.

In Xcode, select an iPhone simulator, open the Test Navigator (**⌘6**), and run the `ConnectedVehicleTests` target. **⌘U** runs the scheme's selected tests, which also include the existing UI test target. The UI tests are still launch/performance templates, not a BLE integration suite.

The 17 unit tests have been verified on an iPhone 16 simulator running iOS 18.4. BLE behavior is validated separately on real hardware.

## BLE protocol

The ESP32 advertises as `ConnectedVehicle`. The app display name is `Vehicle Lab`.

| Characteristic | Properties | Example payload |
| --- | --- | --- |
| Vehicle state | Read, Notify | `ign=1,speed=42.5,rpm=2500,thr=30.0,brk=0,lgt=1` |
| Device identity | Read | `id=VEH-A1B2C3D4E5F6,hw=ESP32-DEVKIT-V1,fw=0.1.0` |
| Wi-Fi configuration | Write | `ssid=Lab Network,password=example-password` |
| Wi-Fi provisioning status | Read, Notify | `idle`, `connecting`, `connected`, `timed_out` |
| Wi-Fi request result | Read, Notify | `idle`, `accepted`, `rejected` |

See [BLE protocol](docs/BLE_PROTOCOL.md) for UUIDs, payload rules, notification behavior, queue semantics, and limitations.

Each board generates a stable ID from the ESP32's factory MAC value, formatted as `VEH-` followed by 12 hexadecimal characters. The ID identifies the board; it is not an authentication credential.

## Try it on hardware

1. Flash the firmware and open the serial monitor. Check startup messages and the OLED's I2C address.
2. Launch Vehicle Lab on your iPhone, select the board under **Nearby vehicles**, and confirm the connection and device identity appear.
3. Turn ignition on and adjust the potentiometer. Compare RPM and speed on the OLED and in the app.
4. Hold the brake to reduce speed, then toggle the headlights.
5. Turn ignition off: speed and RPM become zero while throttle and headlight state remain unchanged.
6. Submit Wi-Fi credentials in the app. Observe `connecting`, followed by success or a timeout. An acknowledged BLE write alone does not mean Wi-Fi connected.
7. With the app active in the foreground, power-cycle the ESP32. Confirm the app reconnects and resumes telemetry when the board returns.

## Code layout

```text
firmware/
  platformio.ini                     Board, framework, and dependencies
  src/main.cpp                       Inputs, simulation, OLED, diagnostics, BLE server setup
  src/BleVehicleService.cpp           Vehicle state and change-only notifications
  src/BleProvisioningService.cpp      Identity, Wi-Fi configuration, and provisioning status
  src/WifiManager.cpp                 Request queue, provisioning states, and deadline
  src/DebouncedButton.cpp             Button debouncing
  include/                           State models and component interfaces

ios/ConnectedVehicle/
  ConnectedVehicle.xcodeproj/         Xcode project and shared scheme
  ConnectedVehicle/
    App/ConnectedVehicleApp.swift     App entry point and manager ownership
    Bluetooth/BluetoothManager.swift  CoreBluetooth lifecycle and provisioning coordination
    Models/                          Payload parsing, state, identity, and credentials
    Views/ContentView.swift           Dashboard composition and connection messages
    Views/VehicleTelemetryView.swift  Vehicle readings
    Views/WifiProvisioningView.swift  Credential entry and provisioning feedback
  ConnectedVehicleTests/             Model and validation unit tests
  ConnectedVehicleUITests/           Template launch and performance tests

docs/BLE_PROTOCOL.md                  BLE protocol reference
```

## Backend

The backend is an ASP.NET Core Minimal API targeting .NET 10. A hosted background service reads new messages from IoT Hub through its Event Hubs-compatible endpoint and logs their JSON payloads. Receipt of changing ESP32 speed readings has been verified. The consumer deserializes JSON into a typed payload and rejects malformed messages, missing speed values, and speeds outside the simulator's finite 0–180 km/h range. The sender is taken from IoT Hub's `iothub-connection-device-id` system metadata; messages without a nonempty device identity are rejected. Rejected messages are logged and skipped. SQLite stores the last valid reading per device in `backend/VehicleLab.Api/telemetry-data/telemetry-db` when running locally from source. Each accepted reading replaces that device's previous row. `GET /vehicles/{deviceId}/telemetry/latest` returns that reading as JSON with HTTP 200, or HTTP 404 when no reading exists. `receivedAt` is the backend processing time, not the device measurement time. The API can retrieve saved readings after a restart when it uses the same database file. Separate ESP32/test-device readings and preservation of the last valid reading after an invalid update have been verified. The endpoint has no authentication and is intended for local development.

Configure the `IoTHub:EventHubConnectionString` key with .NET User Secrets for `backend/VehicleLab.Api`. Use the Event Hubs-compatible connection string with service-connect permissions, not an ESP32 device connection string. User Secrets stores the value outside the repository; never commit it in application settings.

From the repository root:

```bash
DOTNET_ENVIRONMENT=Development dotnet run --project backend/VehicleLab.Api --no-launch-profile --urls http://localhost:5050
```

In another terminal:

```bash
curl -i http://localhost:5050/health
```

Expected response: HTTP 200 with `{"status":"ok"}`. This checks that the API is responding, not Azure connectivity. Local HTTP is used for this development check. The consumer uses `$Default` and starts at new events on each restart; it does not save checkpoints or recover missed messages. Ctrl+C cancels the receive loop and disposes the client. Automatic SAS token renewal, MQTT reconnection, and fresh telemetry after the original token expired have been verified on hardware.

Query the latest reading after the consumer has received telemetry:

```bash
curl -i http://localhost:5050/vehicles/VEH-547A6DCA4B70/telemetry/latest
```

The response contains `deviceId`, `speedKph`, `headlightsOn`, and `receivedAt`. Headlights are an optional Boolean: `true` means on, `false` means off, and `null` means the device did not report the field. Backend acceptance, logging, and API responses for all three states have been verified using the test device. This endpoint returns the cached reading immediately; it does not request a new sample from the ESP32. Clients should inspect `receivedAt` to determine freshness.

The backend also records accepted events in the `telemetry_history` table. Within the configured Event Hub, the partition ID and sequence number identify an event. The backend inserts the history row and updates the latest reading in one transaction. If an event is read again, both tables keep their existing values. Use `GET /vehicles/{deviceId}/telemetry/history` to retrieve up to 20 readings, newest first. The endpoint returns a JSON array with the same fields as the latest-reading endpoint, or an empty array when the device has no history.

`GET /vehicles` returns a JSON array of device IDs with saved telemetry, sorted by ID. A device appears after the backend stores its first valid reading. An empty store returns `[]`.

`GET /vehicles/{deviceId}/profile` returns a known device's ID and display name. The name is `null` until assigned. Use `PUT /vehicles/{deviceId}/profile` with a JSON object such as `{"displayName":"Bench ESP32"}` to set the name. The API trims the name, accepts 1–80 characters, and returns HTTP 404 for unknown devices with a valid request. SQLite stores names separately from telemetry.

`GET /vehicles/profiles` lists device IDs and display names in device ID order. The web fleet uses this list to search by name or ID and updates the sidebar after a successful rename.

### C# formatting

Formatting rules live in `backend/.editorconfig` (four spaces, LF line endings). Before committing C# changes, run:

```bash
dotnet format whitespace backend --folder
git diff --check
```

To verify formatting without modifying files, add `--verify-no-changes` to the formatter command. This formatter applies C# whitespace rules; it does not format `.csproj` XML.

## Status and next steps

Azure IoT Hub message sending and monitoring have been verified with a CLI test device. The ESP32 also connects and authenticates to IoT Hub on real hardware using network time synchronization, SAS tokens, ESP-MQTT, and ESP-IDF's built-in trusted CA bundle. Migrating BLE from Bluedroid to NimBLE-Arduino 2.5.2 increased measured free internal heap before MQTT startup from about 62 KB to 123 KB, allowing TLS verification to complete alongside BLE and Wi-Fi. BLE provisioning has been verified after migration; vehicle telemetry and reconnect behavior still need regression checks. While MQTT is connected, the ESP32 queues simulated speed and headlights telemetry as JSON (for example, `{"speedKph":42.5,"headlightsOn":true}`) every 30 seconds using QoS 1. Changing speed readings from the physical device have been verified with `az iot hub monitor-events`; physical headlights delivery through the backend and latest-reading endpoint has also been verified. Headlights are sampled at the same 30-second interval, so transitions between samples may not be captured. Each interval is a new sample, so unchanged speed can produce repeated values. Samples are skipped while disconnected; this is not durable offline storage. The firmware schedules renewal of the one-hour SAS token five minutes before expiration by stopping MQTT, replacing its credentials, and restarting the client. Wi-Fi and BLE stay configured; stopping the MQTT task can briefly block the main loop. Failed configuration/start attempts are retried at five-second intervals. Renewal and reconnection at approximately 55 minutes, followed by fresh headlights telemetry after the original one-hour token expired, have been verified on hardware without resetting the board or re-provisioning Wi-Fi.

The device key belongs in `firmware/include/AzureIoTSecrets.h.local`, which is ignored by Git. Define `AzureIoTSecrets::DEVICE_KEY` as a `constexpr char[]` containing the registered device's primary key. Never commit this file or print the key or generated SAS token. Configure the hub's **Device hostname** and registered device ID in `firmware/include/AzureIoTConfig.h`.

The ESP32 and iOS app work together on real hardware. Current limitations include:

- No protocol version or request identifiers.
- Request rejections have no detailed reason codes or request correlation; clients must coordinate one request at a time.
- BLE pairing and encrypted access are not configured by the firmware.
- Saved selection uses a local CoreBluetooth peripheral UUID, not authenticated device identity. Discovery results are not continuously expired when devices leave range.
- No implemented background BLE workflow or continuous Wi-Fi connection-loss reporting.
- No automated firmware unit tests or BLE integration tests yet.

Development proceeds in this order:

1. **Finish the iOS experience and device interaction:** asynchronous recovery, access protection, UI polish, and verification.
2. **Build the backend and Azure IoT integration:** device authentication, cloud telemetry ingestion, processing, storage, and APIs. Concrete service choices will be made during that phase.
3. **Build a web dashboard (Vehicle Lab Web):** a React + TypeScript app on top of the backend API with login, a searchable fleet list, vehicle detail with latest telemetry and history, and an add/edit vehicle form with validation. It is designed to be tested (stable `data-testid` attributes, loading, error and empty states) and is the target of the web test suites in [qa-automation-lab](https://github.com/robertoteixeira/qa-automation-lab).
4. **Explore additional mobile implementations:** native Android, Flutter, and React Native.
5. **Extract SDKs:** identify reusable protocol, validation, and communication components from the completed implementations.
