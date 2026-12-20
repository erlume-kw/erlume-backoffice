import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
	DEFAULT_POSITION,
	THUMBNAIL_RATIO,
	canPositionThumbnail,
	getThumbnailArea,
	withThumbnailArea,
	type ThumbnailArea,
} from "@/lib/item-image";

interface ThumbnailPositionerProps {
	/** The item's first photo. Remount (via `key`) when it changes. */
	cover: string;
	/** Current positioned URL, if any. */
	value: string;
	/** Receives the positioned URL, or "" when reset to the default. */
	onChange: (url: string) => void;
	/** Other items' thumbnails, shown alongside for comparison. */
	neighbours: { id: string; url: string }[];
}

const MAX_ZOOM = 3;
const FRAME = "relative w-[255px] max-w-full overflow-hidden bg-muted";
const frameStyle = { aspectRatio: String(THUMBNAIL_RATIO) };

const clamp = (value: number, min: number, max: number) =>
	Math.min(Math.max(value, min), Math.max(min, max));

export function ThumbnailPositioner({
	cover,
	value,
	onChange,
	neighbours,
}: ThumbnailPositionerProps) {
	const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
	const drag = useRef<{ px: number; py: number; area: ThumbnailArea } | null>(null);

	if (!canPositionThumbnail(cover)) {
		return (
			<p className="text-xs text-muted-foreground">
				The thumbnail position can only be adjusted for uploaded photos, not pasted links.
			</p>
		);
	}

	// Largest frame-shaped area that fits the photo — what the website shows by default.
	const maxW = natural ? Math.min(natural.w, natural.h * THUMBNAIL_RATIO) : 0;
	const areaFor = (zoom: number, centreX: number, centreY: number): ThumbnailArea => {
		const w = Math.floor(maxW / zoom);
		const h = Math.floor(maxW / THUMBNAIL_RATIO / zoom);
		return {
			w,
			h,
			x: Math.round(clamp(centreX - w / 2, 0, natural!.w - w)),
			y: Math.round(clamp(centreY - h / 2, 0, natural!.h - h)),
		};
	};
	const defaultArea = (): ThumbnailArea => {
		const full = areaFor(1, 0, 0);
		return {
			...full,
			x: Math.round((natural!.w - full.w) * DEFAULT_POSITION.x),
			y: Math.round((natural!.h - full.h) * DEFAULT_POSITION.y),
		};
	};
	const area = natural ? (getThumbnailArea(value, cover) ?? defaultArea()) : null;
	const zoom = area ? clamp(maxW / area.w, 1, MAX_ZOOM) : 1;

	const commit = (next: ThumbnailArea) => onChange(withThumbnailArea(cover, next));
	const moveTo = (from: ThumbnailArea, x: number, y: number) => {
		if (!natural) return;
		commit({
			...from,
			x: Math.round(clamp(x, 0, natural.w - from.w)),
			y: Math.round(clamp(y, 0, natural.h - from.h)),
		});
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (!area) return;
		const step = Math.max(1, Math.round(area.h * 0.01));
		// Arrow keys move the photo, so the visible area moves the opposite way.
		const moves: Record<string, [number, number]> = {
			ArrowUp: [0, step],
			ArrowDown: [0, -step],
			ArrowLeft: [step, 0],
			ArrowRight: [-step, 0],
		};
		const move = moves[e.key];
		if (!move) return;
		e.preventDefault();
		moveTo(area, area.x + move[0], area.y + move[1]);
	};

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap gap-3">
				<div
					role="group"
					aria-label="Thumbnail position. Drag or use the arrow keys to move the photo."
					tabIndex={0}
					className={`${FRAME} cursor-grab touch-none select-none ring-2 ring-primary active:cursor-grabbing focus-visible:outline-none focus-visible:ring-4`}
					style={frameStyle}
					onKeyDown={handleKeyDown}
					onPointerDown={(e) => {
						if (!area) return;
						e.currentTarget.setPointerCapture(e.pointerId);
						drag.current = { px: e.clientX, py: e.clientY, area };
					}}
					onPointerMove={(e) => {
						if (!drag.current) return;
						const { px, py, area: start } = drag.current;
						const scale = start.w / e.currentTarget.clientWidth;
						moveTo(
							start,
							start.x - (e.clientX - px) * scale,
							start.y - (e.clientY - py) * scale,
						);
					}}
					onPointerUp={() => { drag.current = null; }}
					onPointerCancel={() => { drag.current = null; }}>
					<img
						src={cover}
						alt="Thumbnail preview"
						draggable={false}
						onLoad={(e) =>
							setNatural({
								w: e.currentTarget.naturalWidth,
								h: e.currentTarget.naturalHeight,
							})
						}
						className="pointer-events-none absolute max-w-none"
						style={
							area && natural
								? {
										width: `${(natural.w / area.w) * 100}%`,
										height: `${(natural.h / area.h) * 100}%`,
										left: `${(-area.x / area.w) * 100}%`,
										top: `${(-area.y / area.h) * 100}%`,
									}
								: { opacity: 0 }
						}
					/>
				</div>
				{neighbours.map(({ id, url }) => (
					<div key={id} className={FRAME} style={frameStyle}>
						<img
							src={url}
							alt=""
							className="h-full w-full object-cover"
							style={{
								objectPosition: `${DEFAULT_POSITION.x * 100}% ${DEFAULT_POSITION.y * 100}%`,
							}}
						/>
					</div>
				))}
			</div>
			<div className="flex max-w-[255px] items-center gap-3">
				<span className="text-xs text-muted-foreground">Zoom</span>
				<Slider
					aria-label="Zoom"
					min={1}
					max={MAX_ZOOM}
					step={0.05}
					value={[zoom]}
					disabled={!area}
					onValueChange={([next]) =>
						area && commit(areaFor(next, area.x + area.w / 2, area.y + area.h / 2))
					}
				/>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="h-8 text-xs"
					disabled={!value}
					onClick={() => onChange("")}>
					Reset
				</Button>
			</div>
		</div>
	);
}

export default ThumbnailPositioner;
