# 3VENTR

3VENTR is a location-aware event discovery application for Budapest. It brings together real events from fragmented public sources and presents them through an interactive map, searchable list, and personalized recommendations.

[Open the live application](https://app-3ventr-budapest.tasty-dog-2354.chatgpt.site/)

## Why 3VENTR exists

Useful local events are scattered across venue calendars, ticketing platforms, university pages, student organizations, and social networks. This makes smaller workshops, student events, talks, exhibitions, and community programs difficult to discover.

3VENTR provides one place to explore these opportunities by location, date, price, category, language, age group, and personal interests. The initial focus is Budapest, while the data model and regional configuration are designed to support additional cities later.

## Main features

- Interactive event map with clustering and synchronized list selection
- Automatic event loading for the upcoming 30 days
- Today, tomorrow, weekend, seven-day, later, and precise-date filters
- Distance, price, language, age-group, category, and interest filters
- Personalized and natural-language event recommendations
- Saved events, attendance markers, calendar export, sharing, and directions
- Event source, verification status, and last-check information
- Public event-source tracking with cross-source verification
- CSV import with row-level validation feedback
- Responsive map and list views for desktop and mobile
- Persistent public event cache and scheduled source refreshes

## Data sources and integrity

The application works with public event calendars, venue pages, ticketing platforms, and selected university sources. Imported events are normalized into a common model and deduplicated before display.

Location data is validated against the venue, address, city, country, and coordinates. Events with uncertain locations are withheld from the map instead of receiving invented coordinates. Unknown prices are kept separate from verified free events, and incomplete social-media links remain pending until another public source can corroborate them.

Direct access to complete Facebook or Instagram feeds requires separate Meta API permissions. Without that access, 3VENTR only processes publicly available metadata and corroborating sources.

## Technology

- TypeScript
- React 19 and Next.js-compatible Vinext runtime
- Tailwind CSS
- Cloudflare Workers and D1
- Drizzle ORM
- OpenStreetMap-based mapping
- Zod validation

## Local development

### Requirements

- Node.js 22.13 or newer
- pnpm

### Setup

```bash
pnpm install
pnpm dev
```

The development server prints the local URL when it starts.

### Checks

```bash
pnpm lint
pnpm exec tsc --noEmit --incremental false
pnpm build
```

Environment variables belong in `.env.local`, which is intentionally ignored by Git.

## Project status

3VENTR is an actively developed public beta. The current product focuses on reliable Budapest coverage, particularly for students and young adults, before expanding to more cities and additional verified data sources.
