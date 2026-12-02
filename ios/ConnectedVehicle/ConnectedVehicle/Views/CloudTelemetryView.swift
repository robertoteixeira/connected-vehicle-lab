//
//  CloudTelemetryView.swift
//  ConnectedVehicle
//
//  Created by Roberto Teixeira on 01/12/2026.
//

import SwiftUI

struct CloudTelemetryView: View {
	@AppStorage("cloudBackendAddress")
	private var backendAddress = ""

	@AppStorage("cloudDeviceId")
	private var deviceId = ""

	@State private var telemetry: CloudTelemetry?
	@State private var isLoading = false
	@State private var errorMessage: String?

	var body: some View {
		VStack(alignment: .leading, spacing: 12) {
			Text("Cloud telemetry")
				.font(.headline)

			TextField("Backend URL", text: $backendAddress)
				.keyboardType(.URL)
				.textInputAutocapitalization(.never)
				.autocorrectionDisabled()
				.textFieldStyle(.roundedBorder)

			TextField("Device ID", text: $deviceId)
				.textInputAutocapitalization(.never)
				.autocorrectionDisabled()
				.textFieldStyle(.roundedBorder)

			Button("Refresh cloud reading") {
				Task {
					await refresh()
				}
			}
			.buttonStyle(.borderedProminent)
			.disabled(isLoading)

			if isLoading {
				ProgressView("Fetching latest reading…")
			}

			if let errorMessage {
				Text(errorMessage)
					.foregroundStyle(.red)
			}

			if let telemetry {
				LabeledContent("Device", value: telemetry.deviceId)

				LabeledContent(
					"Speed", value: "\(telemetry.speedKph.formatted()) km/h")

				LabeledContent(
					"Headlights", value: headlightsText(telemetry.headlightsOn))

				LabeledContent(
					"Received by backend",
					value: telemetry.receivedAt.formatted(
						date: .abbreviated, time: .standard))

				TimelineView(.periodic(from: .now, by: 1)) { context in
					let age = context.date.timeIntervalSince(
						telemetry.receivedAt)

					if age < -5 {
						Label(
							"Reading timestamp is ahead of this phone",
							systemImage: "clock"
						)
						.foregroundStyle(.orange)
					} else {
						let seconds = Int(max(0, age))
						let isOld = seconds >= 90

						VStack(alignment: .leading, spacing: 4) {
							Text(
								"Backend received this reading \(seconds) seconds ago"
							)
							.font(.footnote)

							if isOld {
								Label(
									"Old reading - refresh to check for updates",
									systemImage:
										"clock.badge.exclamationmark"
								)
								.font(.footnote)
								.foregroundStyle(.orange)
							}
						}
					}
				}
			}

			Text("Refresh retrieves the backend's last stored sample.")
				.font(.footnote)
				.foregroundStyle(.secondary)
		}
		.disabled(isLoading)
		.padding()
		.background(
			Color.secondary.opacity(0.08),
			in: RoundedRectangle(cornerRadius: 12)
		)
	}

	@MainActor
	private func refresh() async {
		let address = backendAddress.trimmingCharacters(in: .whitespacesAndNewlines)
		let id = deviceId.trimmingCharacters(in: .whitespacesAndNewlines)

		errorMessage = nil
		telemetry = nil

		guard let url = URL(string: address),
			let scheme = url.scheme,
			["http", "https"].contains(scheme),
			url.host != nil,
			!id.isEmpty
		else {
			errorMessage = "Enter a valid backend URL and device ID."
			return
		}

		isLoading = true
		defer { isLoading = false }

		do {
			let client = VehicleAPIClient(baseURL: url)
			telemetry = try await client.latestTelemetry(for: id)
		} catch VehicleAPIError.noReading {
			errorMessage = "No reading is available for this device yet."
		} catch {
			errorMessage = "Couldn't load telemetry: \(error.localizedDescription)"
		}
	}

	private func headlightsText(_ value: Bool?) -> String {
		switch value {
		case true: return "ON"
		case false: return "OFF"
		case nil: return "UNKNOWN"
		}
	}
}
