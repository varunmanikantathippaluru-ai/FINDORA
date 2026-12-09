export const ITEM_CATEGORIES = [
  'Electronics',
  'Bags & Luggage',
  'Wallets & IDs',
  'Keys & Access',
  'Jewelry & Watches',
  'Clothing & Accessories',
  'Drinkware & Gear',
  'Documents',
  'Other',
];

export const MAX_IMAGE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB serverless-safe limit

export const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function validateImageFile(file) {
  if (!file) {
    return { ok: false, error: 'No photograph selected.' };
  }
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return {
      ok: false,
      error: 'Please upload a valid JPEG, PNG, or WebP photograph.',
    };
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return {
      ok: false,
      error: 'Photograph must be under 4 MB.',
    };
  }
  return { ok: true, error: '' };
}
