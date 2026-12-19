/**
 * Thumbnail positioning for item photos.
 *
 * The website's product grid shows the first photo in a 255 × 239 frame. The
 * chosen position is stored in `mainImageUrl` as a Cloudinary view of that first
 * photo, so the photo itself (and the product page) is never altered.
 */
export const THUMBNAIL_RATIO = 255 / 239;

export interface ThumbnailArea {
	x: number;
	y: number;
	w: number;
	h: number;
}

const VERSIONED_UPLOAD = /^(https:\/\/res\.cloudinary\.com\/.+\/upload(?:\/.+)?)(\/v\d+\/.+)$/;
const AREA_SEGMENT = /\/c_crop,w_(\d+),h_(\d+),x_(\d+),y_(\d+)(?=\/v\d+\/)/;

export function canPositionThumbnail(url: string | undefined): boolean {
	return !!url && VERSIONED_UPLOAD.test(url);
}

export function withThumbnailArea(url: string, { x, y, w, h }: ThumbnailArea): string {
	return url.replace(VERSIONED_UPLOAD, `$1/c_crop,w_${w},h_${h},x_${x},y_${y}$2`);
}

/** The saved position, if `mainImageUrl` is a positioned view of `cover`. */
export function getThumbnailArea(
	mainImageUrl: string | undefined,
	cover: string | undefined,
): ThumbnailArea | null {
	const match = mainImageUrl?.match(AREA_SEGMENT);
	if (!mainImageUrl || !match || mainImageUrl.replace(AREA_SEGMENT, "") !== cover) return null;
	const [w, h, x, y] = match.slice(1).map(Number);
	return { x, y, w, h };
}

/** Image to show in lists: the positioned cover if there is one, else the first photo. */
export function getItemThumbnail(item: {
	imageUrls?: string[];
	mainImageUrl?: string;
}): string | undefined {
	const cover = item.imageUrls?.[0];
	return getThumbnailArea(item.mainImageUrl, cover) ? item.mainImageUrl : cover;
}
