# Testing and the QA lab

Automated system tests for this project live in a separate repository:
[qa-automation-lab](https://github.com/robertoteixeira/qa-automation-lab).
It builds this firmware, flashes it to a real ESP32 and checks its
behaviour over serial on every push to that repository.

Tests inside this repository (iOS unit tests in `ConnectedVehicleTests/`)
are described in the main README.

## What runs today

| Job | Where | What it checks |
| --- | --- | --- |
| `hil-boot` | Self-hosted GitHub Actions runner (Ubuntu, label `hil`) with the ESP32 on USB | Builds `firmware/` from `main`, flashes it, resets the board and asserts the boot log |

Boot assertions (`qa-automation-lab/hil/test_boot.py`):

- The firmware prints its banner and boot confirmation.
- The OLED is found on the I2C bus at `0x3C`.
- The vehicle starts in a safe state: ignition off, speed 0.

Planned, in order: BLE tests with `bleak` (vehicle state, device
identity, Wi-Fi provisioning), XCUITest for the iOS app with a mocked BLE
layer, API and k6 load tests for `VehicleLab.Api`.

## Contract: do not change without updating the tests

The lab depends on the details below. Changing any of them turns the
`hil-boot` job red. If you change one on purpose, update the matching
test in `qa-automation-lab` in the same piece of work.

### Serial output

- Baud rate: `115200` (`Serial.begin` in `main.cpp`).
- The boot sequence must print these lines exactly, one per line:

```text
Scanning I2C bus...
I2C device found at address 0x3C
Connected Vehicle Lab
ESP32 booted successfully
Vehicle state: ignition=OFF, speed=0.0 km/h, rpm=0, throttle=0.0%
```

- The `Vehicle state:` line marks the end of boot. The test stops reading
  when it sees it, so it must stay the last boot line and keep the
  `ignition=` and `speed=` fields in that format.
- Tests keep only the output after the ROM's `rst:` line, so log lines
  printed before a reset never reach the assertions.

### Build and flash

- `firmware/platformio.ini`: environment `esp32dev` and
  `upload_speed = 115200`. Faster upload speeds fail on the lab's
  CP2102 USB bridge.
- CI builds with `pio run -d firmware -t upload`, so the firmware must
  build from a clean checkout with no manual steps other than the secrets
  file below.

### Secrets

- `firmware/include/AzureIoTSecrets.h.local` is git-ignored. CI generates
  it from the GitHub secret `AZURE_IOT_DEVICE_KEY` in this form, and
  deletes it after the job:

```cpp
#pragma once
namespace AzureIoTSecrets {
constexpr char DEVICE_KEY[] = "...";
}
```

- If the file name, the namespace or the constant name changes, update the
  "Write device secrets file" step in `qa-automation-lab/.github/workflows/ci.yml`.

### BLE (for the planned BLE tests)

- Service and characteristic UUIDs and payload formats are defined in
  [BLE_PROTOCOL.md](BLE_PROTOCOL.md). Treat that file as the contract.
  Changing a UUID or payload format breaks the iOS app and the BLE tests
  alike.

## Bench rules

- The ESP32 is connected to the lab machine over USB and appears as
  `/dev/esp32` (udev rule on the CP2102, vendor `10c4`, product `ea60`).
- No BLE client (for example the iOS app) may be connected during boot
  tests. Connections print `BLE client connected` and add noise to the log.
- Only one process may use the serial port at a time. Close any serial
  monitor before a test run.

## Running the boot tests locally

On the lab machine, with the board connected:

```bash
cd qa-automation-lab/hil
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/pytest -v -s
```

Set `ESP32_PORT` to use a port other than `/dev/esp32`. The tests reset
the board themselves through the RTS line; no button press is needed.
