// Auto-generated from packages/contracts/fixtures/*.json (read-only)
export const CONTRACT_FIXTURES = {
  "toursSearch": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "slug": "alleppey-backwater-boat-tour",
      "title": "Alleppey Backwater Boat Tour",
      "description": "Shikara ride through Alleppey canals and paddy fields with a licensed local guide.",
      "category": "BOAT",
      "locationName": "Alleppey",
      "languages": [
        "en",
        "ml",
        "hi",
        "fr"
      ],
      "priceInr": 1200,
      "durationMins": 120,
      "coverPhotoUrl": "https://example.invalid/photos/alleppey-cover.jpg",
      "avgRating": 4.7,
      "departures": [
        {
          "id": "22222222-2222-4222-8222-222222222221",
          "tourId": "11111111-1111-4111-8111-111111111111",
          "guideId": "33333333-3333-4333-8333-333333333302",
          "guideName": "Demo Guide (Anil Kumar)",
          "startsAt": "2026-12-12T15:30:00+05:30",
          "endsAt": "2026-12-12T17:30:00+05:30",
          "language": "en",
          "capacity": 20,
          "seatsRemaining": 9,
          "status": "SCHEDULED",
          "guideStatus": "NOT_STARTED",
          "guideArrivedAt": null,
          "pickupPoint": {
            "id": "66666666-6666-4666-8666-666666666601",
            "name": "Alleppey Boat Jetty - Finishing Point",
            "lat": 9.4981,
            "lng": 76.3388,
            "instructions": "Report at the jetty counter 15 minutes before departure; look for the excursions board."
          }
        }
      ]
    }
  ],
  "weatherDecision": {
    "decisionId": "88888888-8888-4888-8888-888888888801",
    "departureId": "22222222-2222-4222-8222-222222222221",
    "agentMode": "SIMULATION",
    "decisionAction": "EXECUTED",
    "riskScore": 92,
    "riskLevel": "CRITICAL",
    "hardThresholdBreached": true,
    "breachedRules": [
      "boat.rainMmPerHr>=20",
      "boat.thunderstorm=true"
    ],
    "recommendedAction": "CANCEL",
    "confidence": 0.94,
    "rationale": "SIMULATION: deterministic fixture forecast breaches boat hard thresholds (heavy rain + thunderstorm). Policy auto-cancel applies; tourists offered one-tap reschedule or refund.",
    "toolCalls": [
      {
        "tool": "get_forecast",
        "input": {
          "departureId": "22222222-2222-4222-8222-222222222221"
        },
        "output": {
          "source": "FIXTURE",
          "rainMmPerHr": 26,
          "windKnots": 22,
          "thunderstormRisk": true
        }
      },
      {
        "tool": "evaluate_risk",
        "input": {
          "tourType": "boat"
        },
        "output": {
          "riskScore": 92,
          "hardThresholdBreached": true
        }
      },
      {
        "tool": "cancel_departure",
        "input": {
          "departureId": "22222222-2222-4222-8222-222222222221"
        },
        "output": {
          "cancelled": true
        }
      }
    ],
    "overrideBy": null,
    "overrideReason": null,
    "createdAt": "2026-12-12T12:00:00+05:30"
  },
  "alerts": [
    {
      "id": "99999999-9999-4999-8999-999999999901",
      "type": "MISSING_GUIDE",
      "departureId": "22222222-2222-4222-8222-222222222223",
      "severity": "CRITICAL",
      "message": "No guide check-in within 30 minutes of departure 22222222-2222-4222-8222-222222222223 (Alleppey Backwater Boat Tour).",
      "acknowledged": false,
      "createdAt": "2026-12-12T12:10:00+05:30"
    }
  ],
  "auditLogs": [
    {
      "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01",
      "actorId": "33333333-3333-4333-8333-333333333303",
      "actorRole": "admin",
      "action": "weather.decision.override",
      "targetType": "agent_decision",
      "targetId": "88888888-8888-4888-8888-888888888802",
      "metadata": {
        "reason": "Borderline fixture: keep active, re-evaluate in 60 minutes."
      },
      "createdAt": "2026-12-12T12:05:00+05:30"
    }
  ],
  "legacyImports": [
    {
      "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01",
      "fileName": "sample_java_export.csv",
      "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "status": "COMPLETED",
      "rowsTotal": 6,
      "rowsImported": 3,
      "rowsFailed": 3,
      "importedAt": "2026-12-12T12:15:00+05:30"
    }
  ],
  "notifications": [
    {
      "id": "cccccccc-cccc-4ccc-8ccc-cccccccccc01",
      "userId": "33333333-3333-4333-8333-333333333301",
      "bookingId": "44444444-4444-4444-8444-444444444401",
      "channel": "IN_APP",
      "title": "Departure cancelled - weather risk",
      "body": "Your Alleppey boat tour was cancelled due to severe weather. Choose one-tap reschedule or a full refund.",
      "read": false,
      "createdAt": "2026-12-12T12:00:30+05:30"
    }
  ],
  "streamPickupEvent": {
    "id": "dddddddd-dddd-4ddd-8ddd-dddddddddd01",
    "type": "pickup.location.updated",
    "version": 1,
    "key": "22222222-2222-4222-8222-222222222221",
    "occurredAt": "2026-12-12T15:12:00+05:30",
    "payload": {
      "departureId": "22222222-2222-4222-8222-222222222221",
      "lat": 9.5012,
      "lng": 76.341,
      "guideStatus": "EN_ROUTE",
      "speedKmh": 18,
      "headingDeg": 142,
      "etaMinutes": 6,
      "reportedAt": "2026-12-12T15:12:00+05:30"
    }
  }
};
