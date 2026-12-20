import { reviewBody, storeFields } from '../../scripts/store-request.mjs';
import { serviceInfo, submitForReview } from '../../scripts/review-inbox.mjs';

export function onRequestGet() {
  return serviceInfo('store');
}

export function onRequestPost(context) {
  return submitForReview(context, 'store', input => {
    const fields = storeFields(input);
    if (!fields) return null;
    const title = 'Store request · ' + fields.name + ' · ' + fields.city + ', ' + fields.country;
    return {title, body:reviewBody(fields)};
  });
}
