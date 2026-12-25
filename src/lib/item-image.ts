/**
 * Thumbnail positioning for item photos.
 *
 * The website's product cards show the first photo in a 255 × 340 frame
 * (ProductCard.tsx there — keep the two in step). The chosen position is stored
 * in `mainImageUrl` so the photo itself (and the product page) is never altered.
 *
 * Two hosting backends are supported during/after the Cloudflare R2 migration:
 *
 *  - Cloudinary covers encode the crop in the URL (`/c_crop,w_,h_,x_,y_/`), so
 *    positioning is a pure string transform, applied on the fly at delivery.
 *  - R2 / Cloudflare covers can't express an exact pixel crop in a URL, so the
 *    crop is *baked*: on save the backend renders the rectangle to a separate
 *    `…-cover…jpg` object (see POST /api/upload/thumbnail). While editing we
 *    carry the chosen area in a `#t=w,h,x,y` fragment on the cover URL so the
 *    live preview round-trips without hitting the backend; the bake happens
 *    once, on save (see `editingToStored`).
 */
export const THUMBNAIL_RATIO = 255 / 340;
/** Which part of an unpositioned photo the website shows (its object-position). */
export const DEFAULT_POSITION = { x: 0.5, y: 0.9 };

export interface ThumbnailArea {
	x: number;
	y: number;
	w: number;
	h: number;
}

const VERSIONED_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/.+\/upload(?:\/.+)?)(\/v\d+\/.+)$/;
const AREA_SEGMENT = /\/c_crop,w_(\d+),h_(\d+),x_(\d+),y_(\d+)(?=\/v\d+\/)/;
/** Our R2 cover-crop endpoint fetches only from these hosts (keep in step with the backend). */
const R2_HOST_SUFFIX = ".erlume.com.kw";

const stripFragment = (url: string): string => url.split("#")[0];
const fileName = (url: string): string => stripFragment(url).split("?")[0].split("/").pop() ?? "";

/** A Cloudinary cover whose crop lives in the URL. */
function isCloudinaryCover(url: string | undefined): url is string {
	return !!url && VERSIONED_UPLOAD.test(url);
}

/** An R2/Cloudflare cover we can crop by baking (our own image origin). */
function isBakeableCover(url: string | undefined): url is string {
	if (!url) return false;
	try {
		const h = new URL(url).hostname;
		return h.endsWith(R2_HOST_SUFFIX);
	} catch {
		return false;
	}
}

/** Can the thumbnail of this cover be positioned at all? (Not for pasted external links.) */
export function canPositionThumbnail(url: string | undefined): boolean {
	return isCloudinaryCover(url) || isBakeableCover(url);
}

/**
 * Encode `area` onto `cover` as an *editing* URL the positioner round-trips.
 * Cloudinary → an on-the-fly `c_crop` URL; R2 → `cover#t=w,h,x,y`.
 */
export function withThumbnailArea(cover: string, { x, y, w, h }: ThumbnailArea): string {
	if (isCloudinaryCover(cover)) {
		return cover.replace(VERSIONED_UPLOAD, `$1/c_crop,w_${w},h_${h},x_${x},y_${y}$2`);
	}
	return `${stripFragment(cover)}#t=${w},${h},${x},${y}`;
}

const ratioOk = (w: number, h: number): boolean => Math.abs(w / h / THUMBNAIL_RATIO - 1) <= 0.02;

/**
 * The area encoded in an *editing* URL (from `withThumbnailArea`), if it is a
 * positioned view of `cover`. Positions saved for a differently shaped frame no
 * longer fit, so they are ignored.
 */
export function getThumbnailArea(
	editingUrl: string | undefined,
	cover: string | undefined,
): ThumbnailArea | null {
	if (!editingUrl || !cover) return null;

	// Cloudinary c_crop of this cover
	const cm = editingUrl.match(AREA_SEGMENT);
	if (cm) {
		if (editingUrl.replace(AREA_SEGMENT, "") !== cover) return null;
		const [w, h, x, y] = cm.slice(1).map(Number);
		return ratioOk(w, h) ? { x, y, w, h } : null;
	}

	// R2 fragment on this cover: cover#t=w,h,x,y
	const fm = editingUrl.match(/#t=(\d+),(\d+),(\d+),(\d+)$/);
	if (fm && stripFragment(editingUrl) === stripFragment(cover)) {
		const [w, h, x, y] = fm.slice(1).map(Number);
		return ratioOk(w, h) ? { x, y, w, h } : null;
	}

	return null;
}

/**
 * Turn a *stored* `mainImageUrl` into the editing URL the positioner expects,
 * so opening an item shows its saved position. Returns "" when there is no
 * usable saved position for the current cover.
 *
 * Stored forms:
 *  - Cloudinary c_crop of cover → already an editing URL.
 *  - Baked R2 cover `<bakedUrl>#t=w,h,x,y;s=<coverFile>` → rebuilt as
 *    `cover#t=w,h,x,y` when the source photo still matches (`s`).
 */
export function storedToEditing(
	mainImageUrl: string | undefined,
	cover: string | undefined,
): string {
	if (!mainImageUrl || !cover) return "";
	if (getThumbnailArea(mainImageUrl, cover)) return mainImageUrl; // Cloudinary editing form
	const m = mainImageUrl.match(/#t=(\d+),(\d+),(\d+),(\d+);s=([^#]+)$/);
	if (m && m[5] === fileName(cover)) {
		return `${stripFragment(cover)}#t=${m[1]},${m[2]},${m[3]},${m[4]}`;
	}
	return "";
}

/**
 * Turn the positioner's editing URL into the value to persist in `mainImageUrl`.
 * Cloudinary positions are a plain string; R2 positions are baked via `bake`
 * (the backend crop endpoint) and stamped with the area + source photo so they
 * can be re-opened for editing later.
 *
 * With no position, falls back to the plain cover (or undefined if it isn't a URL).
 */
export async function editingToStored(
	editingUrl: string | undefined,
	cover: string | undefined,
	bake: (sourceUrl: string, area: ThumbnailArea) => Promise<string>,
): Promise<string | undefined> {
	const area = cover ? getThumbnailArea(editingUrl, cover) : null;
	if (!area || !cover) {
		return cover && /^https?:\/\//.test(cover) ? stripFragment(cover) : undefined;
	}
	if (isCloudinaryCover(cover)) return editingUrl; // on-the-fly c_crop URL
	const bakedUrl = await bake(stripFragment(cover), area);
	return `${bakedUrl}#t=${area.w},${area.h},${area.x},${area.y};s=${fileName(cover)}`;
}

/** Image to show in lists: the positioned/baked cover if there is one, else the first photo. */
export function getItemThumbnail(item: {
	imageUrls?: string[];
	mainImageUrl?: string;
}): string | undefined {
	const cover = item.imageUrls?.[0];
	const main = item.mainImageUrl;
	if (!main) return cover;
	// Baked/migrated/plain R2 cover — trust it (the browser ignores the #fragment).
	if (!main.includes("res.cloudinary.com")) return main;
	// Legacy Cloudinary: use it only when it's a valid positioned crop of the cover.
	return getThumbnailArea(main, cover) ? main : cover;
}
