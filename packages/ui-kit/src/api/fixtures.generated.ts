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
  },
  "healthGo": {
    "departureId": "22222222-2222-4222-8222-222222222221",
    "tourId": "11111111-1111-4111-8111-111111111111",
    "score": 18,
    "level": "GO",
    "factors": [
      {
        "key": "rain",
        "label": "Rain next 6h 2.1 mm/h",
        "value": 2.1,
        "contribution": 6
      },
      {
        "key": "wind",
        "label": "Wind 8 knots",
        "value": 8,
        "contribution": 4
      },
      {
        "key": "wave",
        "label": "Wave height 0.4 m",
        "value": 0.4,
        "contribution": 3
      }
    ],
    "source": "LIVE",
    "forecastWindowHours": 48,
    "outlook48h": [
      {
        "at": "2026-12-12T18:00:00+05:30",
        "rainMmPerHr": 2.1,
        "windKnots": 8,
        "waveHeightM": 0.4,
        "riskScore": 18
      },
      {
        "at": "2026-12-13T06:00:00+05:30",
        "rainMmPerHr": 5.5,
        "windKnots": 11,
        "waveHeightM": 0.7,
        "riskScore": 24
      }
    ],
    "computedAt": "2026-12-12T13:00:00+05:30"
  },
  "healthWatch": {
    "departureId": "22222222-2222-4222-8222-222222222221",
    "tourId": "11111111-1111-4111-8111-111111111111",
    "score": 55,
    "level": "WATCH",
    "factors": [
      {
        "key": "rain",
        "label": "Rain next 6h 12 mm/h (monitor band)",
        "value": 12,
        "contribution": 28
      },
      {
        "key": "wind",
        "label": "Wind 15 knots",
        "value": 15,
        "contribution": 14
      },
      {
        "key": "wave",
        "label": "Wave height 0.9 m",
        "value": 0.9,
        "contribution": 9
      }
    ],
    "source": "LIVE",
    "forecastWindowHours": 48,
    "outlook48h": [
      {
        "at": "2026-12-12T18:00:00+05:30",
        "rainMmPerHr": 2.1,
        "windKnots": 8,
        "waveHeightM": 0.4,
        "riskScore": 55
      },
      {
        "at": "2026-12-13T06:00:00+05:30",
        "rainMmPerHr": 5.5,
        "windKnots": 11,
        "waveHeightM": 0.7,
        "riskScore": 61
      }
    ],
    "computedAt": "2026-12-12T13:00:00+05:30"
  },
  "healthAtRisk": {
    "departureId": "22222222-2222-4222-8222-222222222221",
    "tourId": "11111111-1111-4111-8111-111111111111",
    "score": 88,
    "level": "AT_RISK",
    "factors": [
      {
        "key": "rain",
        "label": "Rain next 6h 26 mm/h (hard breach)",
        "value": 26,
        "contribution": 38
      },
      {
        "key": "thunderstorm",
        "label": "Thunderstorm risk present",
        "value": null,
        "contribution": 25
      },
      {
        "key": "wind",
        "label": "Wind 22 knots",
        "value": 22,
        "contribution": 15
      }
    ],
    "source": "FIXTURE",
    "forecastWindowHours": 48,
    "outlook48h": [
      {
        "at": "2026-12-12T18:00:00+05:30",
        "rainMmPerHr": 2.1,
        "windKnots": 8,
        "waveHeightM": 0.4,
        "riskScore": 88
      },
      {
        "at": "2026-12-13T06:00:00+05:30",
        "rainMmPerHr": 5.5,
        "windKnots": 11,
        "waveHeightM": 0.7,
        "riskScore": 94
      }
    ],
    "computedAt": "2026-12-12T13:00:00+05:30"
  },
  "weatherGuard": {
    "bookingId": "44444444-4444-4444-8444-444444444401",
    "userId": "33333333-3333-4333-8333-333333333301",
    "fallback": "RESCHEDULE",
    "preferredDepartureId": "22222222-2222-4222-8222-222222222225",
    "updatedAt": "2026-12-12T13:00:00+05:30"
  },
  "decisionReceiptVerified": {
    "decisionId": "88888888-8888-4888-8888-888888888903",
    "departureId": "22222222-2222-4222-8222-222222222221",
    "prevHash": "0bccde254c6565ce10669069ef5a5f893922e40172278943f6d2fc0cf22bf7c9",
    "hash": "97a362a4fe4bd633eaab1137cd422561573bdee44275aba86494f6804a62eeff",
    "canonicalRow": {
      "decisionId": "88888888-8888-4888-8888-888888888903",
      "departureId": "22222222-2222-4222-8222-222222222221",
      "agentMode": "GEMINI",
      "riskScore": 92,
      "recommendedAction": "CANCEL",
      "confidence": 0.94,
      "rationale": "Hard threshold breach: heavy rain plus thunderstorm risk."
    },
    "agentMode": "GEMINI",
    "decisionAction": "EXECUTED",
    "riskScore": 92,
    "recommendedAction": "CANCEL",
    "confidence": 0.94,
    "rationale": "Hard threshold breach: heavy rain plus thunderstorm risk.",
    "createdAt": "2026-12-12T12:00:00+05:30",
    "chainValid": true
  },
  "decisionReceiptTampered": {
    "decisionId": "88888888-8888-4888-8888-888888888902",
    "departureId": "22222222-2222-4222-8222-222222222221",
    "prevHash": "2142153e2e7ec2c5c7f28838e55c2953a89276b424e856d71698eb8e1c721645",
    "hash": "0bccde254c6565ce10669069ef5a5f893922e40172278943f6d2fc0cf22bf7c9",
    "canonicalRow": {
      "decisionId": "88888888-8888-4888-8888-888888888902",
      "departureId": "22222222-2222-4222-8222-222222222221",
      "agentMode": "SIMULATION",
      "riskScore": 68,
      "recommendedAction": "MONITOR",
      "confidence": 0.74,
      "rationale": "Tampered rationale after the fact."
    },
    "agentMode": "SIMULATION",
    "decisionAction": "RECOMMENDED",
    "riskScore": 68,
    "recommendedAction": "MONITOR",
    "confidence": 0.74,
    "rationale": "Tampered rationale after the fact.",
    "createdAt": "2026-12-12T11:00:00+05:30",
    "chainValid": false
  },
  "verifyChainValid": {
    "valid": true,
    "entriesChecked": 3,
    "brokenAtDecisionId": null,
    "recomputedTipHash": "97a362a4fe4bd633eaab1137cd422561573bdee44275aba86494f6804a62eeff"
  },
  "verifyChainTampered": {
    "valid": false,
    "entriesChecked": 2,
    "brokenAtDecisionId": "88888888-8888-4888-8888-888888888902",
    "recomputedTipHash": null
  },
  "conciergeSimulation": {
    "reply": "Found 1 boat tour matching your filters.",
    "explanation": "Filtered category=BOAT, language=en, maxPriceInr=2000. Health level GO (score 18). Read-only: no booking was made.",
    "agentMode": "SIMULATION",
    "modelName": null,
    "structuredFilters": {
      "category": "BOAT",
      "language": "en",
      "maxPriceInr": 2000
    },
    "recommendedTours": [
      {
        "id": "11111111-1111-4111-8111-111111111111",
        "slug": "alleppey-backwater-boat-tour",
        "title": "Alleppey Backwater Boat Tour",
        "description": "Shikara ride through Alleppey canals.",
        "category": "BOAT",
        "locationName": "Alleppey",
        "languages": [
          "en",
          "ml"
        ],
        "priceInr": 1200,
        "durationMins": 120,
        "coverPhotoUrl": "https://example.invalid/photos/alleppey-cover.jpg",
        "avgRating": 4.7,
        "departures": []
      }
    ],
    "toolCalls": [
      {
        "tool": "search_tours",
        "input": {
          "category": "BOAT",
          "language": "en",
          "maxPriceInr": 2000
        },
        "output": {
          "count": 1
        }
      },
      {
        "tool": "get_health_score",
        "input": {
          "departureId": "22222222-2222-4222-8222-222222222221"
        },
        "output": {
          "score": 18,
          "level": "GO"
        }
      }
    ]
  },
  "conciergeGemini": {
    "reply": "Found 1 boat tour matching your filters.",
    "explanation": "Filtered category=BOAT, language=en, maxPriceInr=2000. Health level GO (score 18). Read-only: no booking was made.",
    "agentMode": "GEMINI",
    "modelName": "google/gemini-2.5-flash",
    "structuredFilters": {
      "category": "BOAT",
      "language": "en",
      "maxPriceInr": 2000
    },
    "recommendedTours": [
      {
        "id": "11111111-1111-4111-8111-111111111111",
        "slug": "alleppey-backwater-boat-tour",
        "title": "Alleppey Backwater Boat Tour",
        "description": "Shikara ride through Alleppey canals.",
        "category": "BOAT",
        "locationName": "Alleppey",
        "languages": [
          "en",
          "ml"
        ],
        "priceInr": 1200,
        "durationMins": 120,
        "coverPhotoUrl": "https://example.invalid/photos/alleppey-cover.jpg",
        "avgRating": 4.7,
        "departures": []
      }
    ],
    "toolCalls": [
      {
        "tool": "search_tours",
        "input": {
          "category": "BOAT",
          "language": "en",
          "maxPriceInr": 2000
        },
        "output": {
          "count": 1
        }
      },
      {
        "tool": "get_health_score",
        "input": {
          "departureId": "22222222-2222-4222-8222-222222222221"
        },
        "output": {
          "score": 18,
          "level": "GO"
        }
      }
    ]
  },
  "waitlistJoin": {
    "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01",
    "departureId": "22222222-2222-4222-8222-222222222224",
    "userId": "33333333-3333-4333-8333-333333333301",
    "seats": 2,
    "status": "WAITING",
    "position": 3,
    "createdAt": "2026-12-12T13:00:00+05:30"
  },
  "waitlistOffers": [
    {
      "id": "ffffffff-ffff-4fff-8fff-fffffffffff1",
      "entryId": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01",
      "departureId": "22222222-2222-4222-8222-222222222224",
      "seats": 2,
      "status": "PENDING",
      "expiresAt": "2026-12-12T13:30:00+05:30",
      "createdAt": "2026-12-12T13:00:00+05:30"
    }
  ],
  "waitlistAccept": {
    "id": "ffffffff-ffff-4fff-8fff-fffffffffff1",
    "entryId": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01",
    "departureId": "22222222-2222-4222-8222-222222222224",
    "seats": 2,
    "status": "ACCEPTED",
    "expiresAt": "2026-12-12T13:30:00+05:30",
    "createdAt": "2026-12-12T13:00:00+05:30"
  },
  "recoveryMetrics": {
    "retainedRevenuePct": 81.5,
    "seatsRefilled": 14,
    "refundsAvoidedInr": 22400,
    "refundsIssuedInr": 3700,
    "cancellations": 2,
    "waitlistEntries": [
      {
        "id": "eeeeeeee-eeee-4eee-8eee-eeeeeeeeee01",
        "departureId": "22222222-2222-4222-8222-222222222224",
        "userId": "33333333-3333-4333-8333-333333333301",
        "seats": 2,
        "status": "WAITING",
        "position": 3,
        "createdAt": "2026-12-12T13:00:00+05:30"
      }
    ],
    "computedAt": "2026-12-12T13:00:00+05:30"
  },
  "guideReplacements": [
    {
      "recommendationId": "12121212-1212-4121-8121-121212121201",
      "departureId": "22222222-2222-4222-8222-222222222221",
      "guideId": "33333333-3333-4333-8333-333333333304",
      "guideName": "Meera Pillai",
      "languages": [
        "ml",
        "en"
      ],
      "matchScore": 92,
      "reason": "Malayalam+English coverage, 4.9 rating, free at departure time",
      "status": "RECOMMENDED",
      "createdAt": "2026-12-12T13:00:00+05:30"
    },
    {
      "recommendationId": "12121212-1212-4121-8121-121212121202",
      "departureId": "22222222-2222-4222-8222-222222222221",
      "guideId": "33333333-3333-4333-8333-333333333305",
      "guideName": "Jean Dubois",
      "languages": [
        "fr",
        "en"
      ],
      "matchScore": 84,
      "reason": "French+English coverage, free at departure time",
      "status": "RECOMMENDED",
      "createdAt": "2026-12-12T13:00:00+05:30"
    }
  ],
  "ticketsPublicKey": {
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAJn3kZIJOfjxw+8k/rG7F7jNDoc+3eo/o+ZvM+Ea1Wxk=\n-----END PUBLIC KEY-----\n",
    "keyId": "a8faa55fdef1f10c",
    "algorithm": "Ed25519"
  },
  "guideOfflineBundle": {
    "guideId": "33333333-3333-4333-8333-333333333302",
    "expiresAt": "2026-12-13T13:00:00+05:30",
    "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAJn3kZIJOfjxw+8k/rG7F7jNDoc+3eo/o+ZvM+Ea1Wxk=\n-----END PUBLIC KEY-----\n",
    "keyId": "a8faa55fdef1f10c",
    "algorithm": "Ed25519",
    "manifest": [
      {
        "departureId": "22222222-2222-4222-8222-222222222221",
        "tourTitle": "Alleppey Backwater Boat Tour",
        "startsAt": "2026-12-12T15:30:00+05:30",
        "pickupPoint": {
          "id": "66666666-6666-4666-8666-666666666601",
          "name": "Alleppey Boat Jetty - Finishing Point",
          "lat": 9.4981,
          "lng": 76.3388
        },
        "tickets": [
          {
            "ticketId": "55555555-5555-4555-8555-555555555501",
            "bookingId": "44444444-4444-4444-8444-444444444401",
            "seats": 2,
            "guestName": "Demo Tourist"
          }
        ]
      }
    ]
  },
  "guideCheckinsSync": {
    "results": [
      {
        "ticketId": "55555555-5555-4555-8555-555555555501",
        "outcome": "ACCEPTED"
      },
      {
        "ticketId": "55555555-5555-4555-8555-555555555502",
        "outcome": "INVALID_SIGNATURE",
        "message": "Ed25519 signature verification failed"
      },
      {
        "ticketId": "55555555-5555-4555-8555-555555555501",
        "outcome": "DUPLICATE",
        "message": "Ticket already checked in (single-use)"
      }
    ],
    "syncedAt": "2026-12-12T13:00:00+05:30"
  },
  "bookingsShareLink": {
    "shareToken": "share-demo-token-not-a-secret",
    "bookingId": "44444444-4444-4444-8444-444444444401",
    "departureId": "22222222-2222-4222-8222-222222222221",
    "expiresAt": "2026-12-12T19:30:00+05:30",
    "url": "http://localhost:5173/share/share-demo-token-not-a-secret"
  },
  "sharePickupValid": {
    "departureId": "22222222-2222-4222-8222-222222222221",
    "tourTitle": "Alleppey Backwater Boat Tour",
    "startsAt": "2026-12-12T15:30:00+05:30",
    "guideStatus": "EN_ROUTE",
    "pickupPoint": {
      "id": "66666666-6666-4666-8666-666666666601",
      "name": "Alleppey Boat Jetty - Finishing Point",
      "lat": 9.4981,
      "lng": 76.3388
    },
    "etaMinutes": 12,
    "statusLabel": "Guide en route — pickup in about 12 minutes",
    "expiresAt": "2026-12-12T19:30:00+05:30"
  },
  "sharePickupExpired": {
    "error": {
      "code": "SHARE_LINK_EXPIRED",
      "message": "This pickup share link has expired.",
      "details": {
        "expiresAt": "2026-12-12T09:30:00+05:30"
      }
    }
  },
  "departureRoute": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "routeId": "12121212-1212-4121-8121-121212121210",
    "geojson": {
      "type": "LineString",
      "coordinates": [
        [
          76.3388,
          9.495
        ],
        [
          76.339465,
          9.494375
        ],
        [
          76.340378,
          9.493444
        ],
        [
          76.341463,
          9.492375
        ],
        [
          76.342644,
          9.491333
        ],
        [
          76.343849,
          9.490486
        ],
        [
          76.345,
          9.49
        ],
        [
          76.346109,
          9.489859
        ],
        [
          76.347237,
          9.489926
        ],
        [
          76.348387,
          9.490187
        ],
        [
          76.349563,
          9.49063
        ],
        [
          76.350766,
          9.491238
        ],
        [
          76.352,
          9.492
        ],
        [
          76.353229,
          9.49294
        ],
        [
          76.354444,
          9.494074
        ],
        [
          76.355688,
          9.495375
        ],
        [
          76.357,
          9.496815
        ],
        [
          76.358424,
          9.498366
        ],
        [
          76.36,
          9.5
        ],
        [
          76.361757,
          9.501757
        ],
        [
          76.363667,
          9.503667
        ],
        [
          76.365687,
          9.505687
        ],
        [
          76.367778,
          9.507778
        ],
        [
          76.369896,
          9.509896
        ],
        [
          76.372,
          9.512
        ],
        [
          76.374109,
          9.514086
        ],
        [
          76.376259,
          9.516185
        ],
        [
          76.378438,
          9.518313
        ],
        [
          76.38063,
          9.520481
        ],
        [
          76.382822,
          9.522706
        ],
        [
          76.385,
          9.525
        ],
        [
          76.387201,
          9.527419
        ],
        [
          76.389444,
          9.529963
        ],
        [
          76.391688,
          9.532563
        ],
        [
          76.393889,
          9.535148
        ],
        [
          76.396007,
          9.53765
        ],
        [
          76.398,
          9.54
        ],
        [
          76.399875,
          9.542197
        ],
        [
          76.401667,
          9.544296
        ],
        [
          76.403375,
          9.546313
        ],
        [
          76.405,
          9.548259
        ],
        [
          76.406542,
          9.55015
        ],
        [
          76.408,
          9.552
        ],
        [
          76.409421,
          9.553898
        ],
        [
          76.410815,
          9.555852
        ],
        [
          76.412125,
          9.55775
        ],
        [
          76.413296,
          9.559481
        ],
        [
          76.414273,
          9.560935
        ],
        [
          76.415,
          9.562
        ]
      ]
    },
    "totalDistanceM": 12137.4,
    "stops": [
      {
        "id": "13131313-1313-4131-8131-131313131301",
        "label": "Punnamada Finishing Point",
        "kind": "PICKUP",
        "lat": 9.495,
        "lng": 76.3388,
        "distanceAlongM": 0
      },
      {
        "id": "13131313-1313-4131-8131-131313131302",
        "label": "Canal View Bridge (Mancompu)",
        "kind": "WAYPOINT",
        "lat": 9.512,
        "lng": 76.372,
        "distanceAlongM": 4834
      },
      {
        "id": "13131313-1313-4131-8131-131313131303",
        "label": "Kuttanad Dock",
        "kind": "DOCK",
        "lat": 9.562,
        "lng": 76.415,
        "distanceAlongM": 12137.4
      }
    ]
  },
  "tripBoarding": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "BOARDING",
    "progressPct": 0,
    "etaSeconds": 2023,
    "distanceRemainingM": 12137.4,
    "currentStopId": "13131313-1313-4131-8131-131313131301",
    "boatPosition": {
      "lat": 9.495,
      "lng": 76.3388,
      "bearingDeg": 133.6
    },
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "tripCruising": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "CRUISING",
    "progressPct": 45,
    "etaSeconds": 1113,
    "distanceRemainingM": 6675.6,
    "currentStopId": "13131313-1313-4131-8131-131313131302",
    "boatPosition": {
      "lat": 9.515986,
      "lng": 76.376055,
      "bearingDeg": 45.3
    },
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "tripApproaching": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "APPROACHING",
    "progressPct": 90,
    "etaSeconds": 202,
    "distanceRemainingM": 1213.7,
    "currentStopId": "13131313-1313-4131-8131-131313131303",
    "boatPosition": {
      "lat": 9.552996,
      "lng": 76.408746,
      "bearingDeg": 36.4
    },
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "tripArrived": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "ARRIVED",
    "progressPct": 100,
    "etaSeconds": 0,
    "distanceRemainingM": 0,
    "currentStopId": "13131313-1313-4131-8131-131313131303",
    "boatPosition": {
      "lat": 9.562,
      "lng": 76.415,
      "bearingDeg": 33.9
    },
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "tripCompleted": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "COMPLETED",
    "progressPct": 100,
    "etaSeconds": 0,
    "distanceRemainingM": 0,
    "currentStopId": "13131313-1313-4131-8131-131313131303",
    "boatPosition": {
      "lat": 9.562,
      "lng": 76.415,
      "bearingDeg": 33.9
    },
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "voiceConsentPut": {
    "userId": "33333333-3333-4333-8333-333333333301",
    "voiceCallConsent": true,
    "phoneE164Masked": "+91*****1007",
    "preferredLanguage": "ml",
    "consentAt": "2026-12-13T10:00:00+05:30",
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "voiceCallRespond": {
    "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01",
    "campaignId": "abababab-abab-4aba-8aba-ababababab01",
    "bookingId": "44444444-4444-4444-8444-444444444401",
    "phoneMasked": "+91*****1001",
    "language": "en",
    "status": "ANSWERED",
    "attempts": 1,
    "response": "COMING",
    "providerCallId": "mock-call-001",
    "error": null
  },
  "adminVoiceCampaigns": [
    {
      "id": "abababab-abab-4aba-8aba-ababababab01",
      "departureId": "99999999-9999-4999-8999-999999999901",
      "stopId": "13131313-1313-4131-8131-131313131303",
      "status": "IN_PROGRESS",
      "triggerReason": "ETA",
      "providerMode": "MOCK",
      "mode": "MOCK",
      "startedAt": "2026-12-13T10:00:00+05:30",
      "completedAt": null,
      "totalCalls": 6
    }
  ],
  "adminVoiceCampaignDetail": {
    "campaign": {
      "id": "abababab-abab-4aba-8aba-ababababab01",
      "departureId": "99999999-9999-4999-8999-999999999901",
      "stopId": "13131313-1313-4131-8131-131313131303",
      "status": "IN_PROGRESS",
      "triggerReason": "ETA",
      "providerMode": "MOCK",
      "mode": "MOCK",
      "startedAt": "2026-12-13T10:00:00+05:30",
      "completedAt": null,
      "totalCalls": 6
    },
    "calls": [
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd01",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444401",
        "phoneMasked": "+91*****1001",
        "language": "en",
        "status": "ANSWERED",
        "attempts": 1,
        "response": "COMING",
        "providerCallId": "mock-call-001",
        "error": null
      },
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd02",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444402",
        "phoneMasked": "+91*****1002",
        "language": "ml",
        "status": "ANSWERED",
        "attempts": 1,
        "response": "NEED_MORE_TIME",
        "providerCallId": "mock-call-002",
        "error": null
      },
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd03",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444403",
        "phoneMasked": "+91*****1003",
        "language": "hi",
        "status": "NO_ANSWER",
        "attempts": 2,
        "response": "NONE",
        "providerCallId": "mock-call-003",
        "error": null
      },
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd04",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444404",
        "phoneMasked": "+91*****1004",
        "language": "en",
        "status": "FAILED",
        "attempts": 1,
        "response": "NONE",
        "providerCallId": null,
        "error": "provider timeout (mock)"
      },
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd05",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444405",
        "phoneMasked": "+91*****1005",
        "language": "fr",
        "status": "OPTED_OUT",
        "attempts": 0,
        "response": "NONE",
        "providerCallId": null,
        "error": null
      },
      {
        "id": "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcd06",
        "campaignId": "abababab-abab-4aba-8aba-ababababab01",
        "bookingId": "44444444-4444-4444-8444-444444444406",
        "phoneMasked": "+91*****1006",
        "language": "en",
        "status": "SKIPPED_NO_CONSENT",
        "attempts": 0,
        "response": "NONE",
        "providerCallId": null,
        "error": null
      }
    ],
    "templatePreview": {
      "en": "Hello {{firstName}}, your {{tour}} boat reaches {{stop}} in about {{etaMinutes}} minutes. Press 1 if you are on your way, 2 if you need more time.",
      "ml": "ഹലോ {{firstName}}, നിങ്ങളുടെ {{tour}} ബോട്ട് {{etaMinutes}} മിനിറ്റിനുള്ളിൽ {{stop}}-ൽ എത്തും. വരുന്നുണ്ടെങ്കിൽ 1 അമർത്തുക, കൂടുതൽ സമയം വേണമെങ്കിൽ 2 അമർത്തുക.",
      "hi": "नमस्ते {{firstName}}, आपकी {{tour}} नाव {{etaMinutes}} मिनट में {{stop}} पहुँचेगी। आ रहे हों तो 1 दबाएँ, और समय चाहिए तो 2 दबाएँ।",
      "fr": "Bonjour {{firstName}}, votre bateau {{tour}} arrive à {{stop}} dans environ {{etaMinutes}} minutes. Appuyez sur 1 si vous êtes en route, sur 2 si vous avez besoin de plus de temps."
    }
  },
  "guideAlertsSummary": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "totalCalls": 6,
    "answered": 2,
    "coming": 1,
    "needMoreTime": 1,
    "noAnswer": 1,
    "failed": 1,
    "optedOut": 1,
    "skippedNoConsent": 1,
    "skippedQuietHours": 0,
    "updatedAt": "2026-12-13T10:00:00+05:30"
  },
  "guideCallResponses": [
    {
      "bookingId": "44444444-4444-4444-8444-444444444401",
      "guestFirstName": "Ananya",
      "response": "COMING",
      "seats": 2,
      "respondedAt": "2026-12-13T10:00:00+05:30"
    },
    {
      "bookingId": "44444444-4444-4444-8444-444444444402",
      "guestFirstName": "Liam",
      "response": "NEED_MORE_TIME",
      "seats": 1,
      "respondedAt": "2026-12-13T10:00:00+05:30"
    }
  ],
  "guideWaitGrace": {
    "departureId": "99999999-9999-4999-8999-999999999901",
    "stopId": "13131313-1313-4131-8131-131313131303",
    "graceMinutes": 10,
    "expiresAt": "2026-12-13T10:10:00+05:30"
  },
  "demoSail": {
    "started": true,
    "departureId": "99999999-9999-4999-8999-999999999901",
    "phase": "CRUISING"
  },
  "demoTriggerArrivalCalls": {
    "campaignId": "abababab-abab-4aba-8aba-ababababab01",
    "providerMode": "MOCK",
    "status": "STARTED"
  }
};
