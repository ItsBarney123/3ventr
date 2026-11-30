import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const profiles = sqliteTable("profiles", {
  userId: text("user_id").primaryKey(),
  occupation: text("occupation").notNull(),
  interestsJson: text("interests_json").notNull(),
  topicInterestsJson: text("topic_interests_json").notNull().default("[]"),
  customInterestsJson: text("custom_interests_json").notNull().default("[]"),
  maxPriceHuf: integer("max_price_huf").notNull(),
  homeLocation: text("home_location").notNull(),
  homeLat: real("home_lat").notNull(),
  homeLng: real("home_lng").notNull(),
  radiusKm: real("radius_km").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const eventActions = sqliteTable(
  "event_actions",
  {
    userId: text("user_id").notNull(),
    eventId: text("event_id").notNull(),
    action: text("action", { enum: ["saved", "going"] }).notNull(),
    snapshotJson: text("snapshot_json").notNull().default("{}"),
    createdAt: integer("created_at").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.eventId] }),
    index("idx_event_actions_user_updated").on(table.userId, table.updatedAt),
  ],
);

export const importedEvents = sqliteTable(
  "imported_events",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    venue: text("venue").notNull(),
    address: text("address").notNull(),
    district: text("district").notNull(),
    lat: real("lat").notNull(),
    lng: real("lng").notNull(),
    startAt: text("start_at").notNull(),
    endAt: text("end_at"),
    priceHuf: integer("price_huf").notNull(),
    category: text("category").notNull(),
    categoriesJson: text("categories_json").notNull().default("[]"),
    topicsJson: text("topics_json").notNull().default("[]"),
    popularity: integer("popularity").notNull(),
    source: text("source").notNull(),
    sourceUrl: text("source_url"),
    locationStatus: text("location_status").notNull().default("unverified"),
    verificationStatus: text("verification_status").notNull().default("pending"),
    locationSource: text("location_source").notNull().default(""),
    locationCheckedAt: integer("location_checked_at"),
    countryCode: text("country_code"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_imported_events_owner_start").on(table.ownerId, table.startAt),
  ],
);

export const watchedSources = sqliteTable(
  "watched_sources",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    label: text("label").notNull(),
    url: text("url").notNull(),
    focus: text("focus").notNull(),
    status: text("status", { enum: ["pending", "accepted", "failed"] }).notNull().default("pending"),
    statusMessage: text("status_message").notNull().default("Feldolgozásra vár."),
    confidence: integer("confidence"),
    evidenceJson: text("evidence_json").notNull().default("[]"),
    checkedAt: integer("checked_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_watched_sources_user_created").on(table.userId, table.createdAt)],
);

export const geocodeCache = sqliteTable("geocode_cache", {
  query: text("query").primaryKey(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  displayName: text("display_name").notNull(),
  countryCode: text("country_code"),
  locality: text("locality"),
  precision: text("precision").notNull().default("unknown"),
  updatedAt: integer("updated_at").notNull(),
});

export const eventRefreshCache = sqliteTable("event_refresh_cache", {
  cacheKey: text("cache_key").primaryKey(),
  payloadJson: text("payload_json").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const searchHistory = sqliteTable(
  "search_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: text("user_id").notNull(),
    query: text("query").notNull(),
    location: text("location").notNull(),
    filtersJson: text("filters_json").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [index("idx_search_history_user_created").on(table.userId, table.createdAt)],
);

export const eventCatalog = sqliteTable(
  "event_catalog",
  {
    id: text("id").primaryKey(),
    canonicalKey: text("canonical_key").notNull().unique(),
    payloadJson: text("payload_json").notNull(),
    startAt: text("start_at").notNull(),
    endAt: text("end_at"),
    locationStatus: text("location_status").notNull(),
    verificationStatus: text("verification_status").notNull(),
    firstSeenAt: integer("first_seen_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    index("idx_event_catalog_start").on(table.startAt),
    index("idx_event_catalog_location_status").on(table.locationStatus, table.startAt),
  ],
);

export const eventReports = sqliteTable(
  "event_reports",
  {
    id: text("id").primaryKey(),
    eventId: text("event_id").notNull(),
    userId: text("user_id").notNull(),
    reason: text("reason").notNull(),
    note: text("note").notNull().default(""),
    snapshotJson: text("snapshot_json").notNull(),
    status: text("status").notNull().default("open"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    index("idx_event_reports_event_created").on(table.eventId, table.createdAt),
    index("idx_event_reports_user_created").on(table.userId, table.createdAt),
  ],
);

export const requestRateLimits = sqliteTable("request_rate_limits", {
  key: text("key").primaryKey(),
  windowStartedAt: integer("window_started_at").notNull(),
  count: integer("count").notNull(),
});
