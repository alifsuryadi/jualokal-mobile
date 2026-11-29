/**
 * Aturan jual, TypeScript murni: validasi form dan pembentuk dokumen Firestore.
 *
 * Pembentuk dokumen dipakai app (src/lib/selling.ts) DAN uji rules (scripts/rules.test.mjs),
 * jadi uji membuktikan bahwa data yang benar-benar ditulis app lolos `firestore.rules`.
 * Nilai waktu server (`serverTimestamp()`) diberikan pemanggil lewat `now`, supaya modul ini
 * tetap tanpa import Firebase.
 *
 * Tetap TypeScript yang bisa di-strip Node: tanpa enum dan tanpa import. Sel grid (`area`)
 * dihitung pemanggil dengan `snapToAreaCell` dari discovery.ts.
 */

/** Kuota tier Basic. Kuota sebenarnya mengikuti tier + slot tambahan (src/domain/tier.ts). */
export const BASIC_SLOT_LIMIT = 5;
export const PHOTO_MIN = 3;
export const PHOTO_MAX = 5;
export const TITLE_MIN = 3;
export const TITLE_MAX = 80;
export const PRICE_MIN = 1_000;
export const PRICE_MAX = 100_000_000;
/** Batas data base64 per dokumen foto (dokumen Firestore maks 1 MiB). */
export const PHOTO_DATA_MAX = 900_000;
export const THUMB_DATA_MAX = 40_000;

const CATEGORY_IDS = ['pakaian', 'aksesori', 'elektronik_kecil', 'buku', 'mainan', 'hobi', 'rumah_tangga'];
const CONDITION_IDS = ['seperti_baru', 'sangat_baik', 'baik', 'cukup'];

export function photoDocId(listingId: string, index: number): string {
  return `${listingId}_${index}`;
}

/** "Rani W." dari profil; sama dengan `publicNameOf` di rules. */
export function publicNameOf(firstName: string, lastInitial: string | null): string {
  return lastInitial === null ? firstName : `${firstName} ${lastInitial}.`;
}

/** "120.000", "Rp 120000", "120 000" → 120000. Selain angka diabaikan. */
export function parsePriceInput(text: string): number | null {
  const digits = text.replace(/\D/g, '');
  if (digits.length === 0 || digits.length > 9) return null;
  return Number(digits);
}

export function formatPriceInput(value: number | null): string {
  return value === null ? '' : value.toLocaleString('id-ID');
}

export type ListingDraft = {
  title: string;
  category: string | null;
  condition: string | null;
  priceText: string;
  defects: string;
  included: string;
  size: string;
  photoCount: number;
};

export type ValidListing = {
  title: string;
  category: string;
  condition: string;
  priceIdr: number;
  defects: string | null;
  included: string | null;
  size: string | null;
};

export type DraftErrors = Partial<Record<'title' | 'category' | 'condition' | 'price' | 'photos' | 'defects' | 'included' | 'size', string>>;

const optional = (text: string) => {
  const trimmed = text.trim();
  return trimmed.length === 0 ? null : trimmed;
};

export function validateListingDraft(draft: ListingDraft): { ok: true; value: ValidListing } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const title = draft.title.trim().replace(/\s+/g, ' ');
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) {
    errors.title = `Nama barang ${TITLE_MIN}–${TITLE_MAX} huruf.`;
  }
  if (draft.category === null || !CATEGORY_IDS.includes(draft.category)) errors.category = 'Pilih kategori.';
  if (draft.condition === null || !CONDITION_IDS.includes(draft.condition)) errors.condition = 'Pilih kondisi.';
  const price = parsePriceInput(draft.priceText);
  if (price === null || price < PRICE_MIN || price > PRICE_MAX) {
    errors.price = 'Harga antara Rp1.000 dan Rp100.000.000.';
  }
  if (draft.photoCount < PHOTO_MIN || draft.photoCount > PHOTO_MAX) {
    errors.photos = `Tambahkan ${PHOTO_MIN}–${PHOTO_MAX} foto.`;
  }
  if (draft.defects.trim().length > 300) errors.defects = 'Maksimal 300 huruf.';
  if (draft.included.trim().length > 300) errors.included = 'Maksimal 300 huruf.';
  if (draft.size.trim().length > 120) errors.size = 'Maksimal 120 huruf.';

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      title,
      category: draft.category as string,
      condition: draft.condition as string,
      priceIdr: price as number,
      defects: optional(draft.defects),
      included: optional(draft.included),
      size: optional(draft.size),
    },
  };
}

// ---------------------------------------------------------------------------
// Pembentuk dokumen (harus cocok persis dengan firestore.rules)

export type AreaCell = { lat: number; lng: number; row: number; col: number; cell: string };

export function anchorDoc(anchor: { lat: number; lng: number }, now: unknown) {
  return { lat: anchor.lat, lng: anchor.lng, created_at: now };
}

export function lapakDoc(
  input: {
    sellerId: string;
    publicName: string;
    successfulHandoverCount: number;
    transactionPartnerCount: number;
    area: AreaCell;
  },
  now: unknown,
) {
  return {
    seller_id: input.sellerId,
    public_name: input.publicName,
    successful_handover_count: input.successfulHandoverCount,
    transaction_partner_count: input.transactionPartnerCount,
    area_lat: input.area.lat,
    area_lng: input.area.lng,
    area_row: input.area.row,
    area_col: input.area.col,
    area_cell: input.area.cell,
    is_active: true,
    active_listing_count: 0,
    last_listing_id: null,
    created_at: now,
    updated_at: now,
  };
}

export function listingDoc(
  input: {
    listingId: string;
    sellerId: string;
    listing: ValidListing;
    photoCount: number;
    thumb: string;
    area: { lat: number; lng: number };
  },
  now: unknown,
) {
  return {
    listing_id: input.listingId,
    seller_id: input.sellerId,
    title: input.listing.title,
    category: input.listing.category,
    condition: input.listing.condition,
    price_idr: input.listing.priceIdr,
    photo_keys: [],
    photo_count: input.photoCount,
    thumb: input.thumb,
    status: 'active',
    published_at: now,
    area_lat: input.area.lat,
    area_lng: input.area.lng,
    defects: input.listing.defects,
    included: input.listing.included,
    size: input.listing.size,
  };
}

export function photoDoc(input: { listingId: string; sellerId: string; index: number; data: string }, now: unknown) {
  return {
    listing_id: input.listingId,
    seller_id: input.sellerId,
    index: input.index,
    data: input.data,
    created_at: now,
  };
}

/** Perubahan counter slot untuk listing tertentu (+1 saat pasang, −1 saat ditarik). */
export function slotChange(currentCount: number, listingId: string, delta: 1 | -1, now: unknown) {
  return { active_listing_count: currentCount + delta, last_listing_id: listingId, updated_at: now };
}
