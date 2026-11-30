//
//  CloudTelemetry.swift
//  ConnectedVehicle
//
//  Created by Roberto Teixeira on 29/11/2026.
//

import Foundation

struct CloudTelemetry: Decodable {
	let deviceId: String
	let speedKph: Double
	let headlightsOn: Bool?
	let receivedAt: Date
}
