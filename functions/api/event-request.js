import { currentVenue, directoryVenues, eventBody, eventFields } from '../../scripts/event-request.mjs';
import { serviceInfo, submitForReview } from '../../scripts/review-inbox.mjs';

export function onRequestGet() {
  return serviceInfo('event');
}

export function onRequestPost(context) {
  return submitForReview(context, 'event', async input => {
    const fields = eventFields(input);
    if (!fields) return null;
    // Only read this Pages deployment's own static file. Never request the
    // suggested registration link or forward the visitor's request headers.
    const url = new URL('/shops/latest.json', context.request.url);
    const directory = await context.env.ASSETS.fetch(url);
    if (!directory.ok) throw new Error('Directory unavailable');
    const venue = currentVenue(fields, directoryVenues(await directory.json()));
    if (!venue) return null;
    const title = ['Event request', fields.date, venue.name, fields.title].join(' · ').replace(/\s+/gu,' ');
    return {title, body:eventBody(fields)};
  });
}
