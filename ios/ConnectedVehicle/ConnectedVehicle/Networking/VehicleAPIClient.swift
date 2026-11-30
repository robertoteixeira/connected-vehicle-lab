//
//  VehicleAPIClient.swift
//  ConnectedVehicle
//
//  Created by Roberto Teixeira on 29/11/2026.
//

import Foundation

struct VehicleAPIClient {
	let baseURL: URL

	func latestTelemetry(for deviceId: String) async throws -> CloudTelemetry {
		let url =
			baseURL
			.appendingPathComponent("vehicles")
			.appendingPathComponent(deviceId)
			.appendingPathComponent("telemetry")
			.appendingPathComponent("latest")

		let (data, response) = try await URLSession.shared.data(from: url)

		guard let response = response as? HTTPURLResponse else {
			throw VehicleAPIError.invalidResponse
		}

		if response.statusCode == 404 {
			throw VehicleAPIError.noReading
		}

		guard response.statusCode == 200 else {
			throw VehicleAPIError.httpStatus(response.statusCode)
		}

		let decoder = JSONDecoder()

		decoder.dateDecodingStrategy = .custom { decoder in
			let container = try decoder.singleValueContainer()
			let value = try container.decode(String.self)

			let formatter = ISO8601DateFormatter()
			formatter.formatOptions = [
				.withInternetDateTime,
				.withFractionalSeconds,
			]

			if let date = formatter.date(from: value) {
				return date
			}

			formatter.formatOptions = [.withInternetDateTime]

			if let date = formatter.date(from: value) {
				return date
			}

			throw DecodingError.dataCorruptedError(
				in: container,
				debugDescription: "Invalid telemetry timestamp"
			)
		}

		return try decoder.decode(CloudTelemetry.self, from: data)
	}
}

enum VehicleAPIError: Error {
	case invalidResponse
	case noReading
	case httpStatus(Int)
}
