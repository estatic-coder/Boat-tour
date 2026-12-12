db = db.getSiblingDB('excursions_nosql');
db.tour_photos.createIndex({ tourId: 1, sortOrder: 1 });
db.reviews.createIndex({ tourId: 1, createdAt: -1 });
db.gps_logs.createIndex({ departureId: 1, recordedAt: -1 });
db.notifications_log.createIndex({ userId: 1, createdAt: -1 });
// TTL: GPS breadcrumbs retained 30 days (prompt model: gps_pickup_logs; running code uses gps_logs - index both, CR-003).
db.gps_logs.createIndex({ recordedAt: 1 }, { expireAfterSeconds: 2592000 });
db.gps_pickup_logs.createIndex({ departureId: 1, reportedAt: -1 });
db.gps_pickup_logs.createIndex({ reportedAt: 1 }, { expireAfterSeconds: 2592000 });
db.tour_media.createIndex({ tourId: 1, sortOrder: 1 });
