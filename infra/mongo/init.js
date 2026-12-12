db = db.getSiblingDB('excursions_nosql');
db.tour_photos.createIndex({ tourId: 1, sortOrder: 1 });
db.reviews.createIndex({ tourId: 1, createdAt: -1 });
db.gps_logs.createIndex({ departureId: 1, recordedAt: -1 });
db.notifications_log.createIndex({ userId: 1, createdAt: -1 });
