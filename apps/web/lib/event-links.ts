import type { EventPageData } from '@sehne/shared';
import { SITE_URL } from './seo';

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]|\.\d{3}/g, '');
const place = (venue: { name: string; address: string }) => `${venue.name}, ${venue.address}`;

export const googleCalendarUrl = (event: EventPageData, url: string) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: 'TEMPLATE', text: event.title, dates: `${stamp(event.startsAt)}/${stamp(event.endsAt)}`, details: `${event.summary}\n${url}`, ...(event.venue && { location: place(event.venue) }) })}`;

export const mapsUrl = (venue: NonNullable<EventPageData['venue']>) =>
  `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: venue.lat !== null && venue.lng !== null ? `${venue.lat},${venue.lng}` : place(venue) })}`;

/** schema.org/Event: Google tədbiri tarix və yerlə göstərə bilsin. */
export function eventLd(event: EventPageData, url: string, organizer: string) {
  const online = { '@type': 'VirtualLocation', url };
  const venue = event.venue && {
    '@type': 'Place',
    name: event.venue.name,
    address: event.venue.address,
    ...(event.venue.lat !== null && { geo: { '@type': 'GeoCoordinates', latitude: event.venue.lat, longitude: event.venue.lng } }),
  };
  const mode = { LIVE: 'Offline', ONLINE: 'Online', HYBRID: 'Mixed' }[event.format];
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: event.title,
    description: event.summary,
    url,
    startDate: event.startsAt,
    endDate: event.endsAt,
    eventStatus: `https://schema.org/${event.cancelled ? 'EventCancelled' : 'EventScheduled'}`,
    eventAttendanceMode: `https://schema.org/${mode}EventAttendanceMode`,
    location: event.format === 'ONLINE' ? online : event.format === 'HYBRID' ? [venue, online] : venue,
    ...(event.cover && { image: [`${SITE_URL}/api/v1/media/${event.cover.id}/${event.cover.widths.at(-1)}`] }),
    ...(event.guests.length > 0 && { performer: event.guests.map((guest) => ({ '@type': 'Person', name: guest.name })) }),
    ...(event.sale && event.sale.state !== 'invite' && event.sale.state !== 'ended' && {
      offers: {
        '@type': 'AggregateOffer',
        url: `${url}/qeydiyyat`,
        lowPrice: (event.sale.from / 100).toFixed(2),
        priceCurrency: 'AZN',
        availability: `https://schema.org/${{ on: 'InStock', soon: 'PreSale', sold_out: 'SoldOut' }[event.sale.state]}`,
      },
    }),
    organizer: { '@type': 'Organization', name: organizer, url: SITE_URL },
  };
}
