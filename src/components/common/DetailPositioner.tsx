import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

/**
 * Detail framing for a product-page (gallery) photo.
 *
 * Same interaction as the thumbnail positioner — grab to move, slider to zoom —
 * but for the mobile product-page crop, and WITHOUT baking. The chosen rectangle
 * is stored on the photo's URL as `#df=fx,fy,fw,fh` (fractions 0–1 of the natural
 * image), so the storefront reproduces it with a background crop at any delivery
 * size (see MobileCarousel there — keep the ratio in step). The full photo is
 * still shown on desktop. Reset clears the fragment (plain centred cover).
 */
interface Area {
	x: number;
	y: number;
	w: number;
	h: number;
}

const MAX_ZOOM = 3;
const FRAME = "relative w-[240px] max-w-full overflow-hidden bg-muted";
const FRAG = /#df=([\d.]+),([\d.]+),([\d.]+),([\d.]+)$/;

const clamp = (value: number, min: number, max: number) =>
	Math.min(Math.max(value, min), Math.max(min, max));
const plain = (url: string): string => url.split("#")[0];
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

function fractionsOf(url: string): { fx: number; fy: number; fw: number; fh: number } | null {
	const m = url.match(FRAG);
	if (!m) return null;
	const [fx, fy, fw, fh] = m.slice(1).map(Number);
	if (![fx, fy, fw, fh].every((n) => Number.isFinite(n))) return null;
	return { fx, fy, fw, fh };
}

interface DetailPositionerProps {
	/** The gallery photo URL, possibly carrying a `#df=` crop. */
	url: string;
	/** Frame aspect ratio (width / height) — match the storefront mobile frame. */
	ratio: number;
	/** Receives the URL with the new crop, or the plain URL when reset/centred. */
	onChange: (url: string) => void;
}

export function DetailPositioner({ url, ratio, onChange }: DetailPositionerProps) {
	const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
	const drag = useRef<{ px: number; py: number; area: Area } | null>(null);

	// Largest frame-shaped rectangle that fits the photo — the default (object-cover).
	const maxW = natural ? Math.min(natural.w, natural.h * ratio) : 0;
	const areaFor = (zoom: number, centreX: number, centreY: number): Area => {
		const w = Math.floor(maxW / zoom);
		const h = Math.floor(maxW / ratio / zoom);
		return {
			w,
			h,
			x: Math.round(clamp(centreX - w / 2, 0, natural!.w - w)),
			y: Math.round(clamp(centreY - h / 2, 0, natural!.h - h)),
		};
	};
	const defaultArea = (): Area => {
		const full = areaFor(1, 0, 0);
		return {
			...full,
			x: Math.round((natural!.w - full.w) * 0.5),
			y: Math.round((natural!.h - full.h) * 0.5),
		};
	};
	const areaFromUrl = (): Area | null => {
		if (!natural) return null;
		const f = fractionsOf(url);
		if (!f) return defaultArea();
		return {
			x: Math.round(f.fx * natural.w),
			y: Math.round(f.fy * natural.h),
			w: Math.round(f.fw * natural.w),
			h: Math.round(f.fh * natural.h),
		};
	};
	const area = areaFromUrl();
	const zoom = area ? clamp(maxW / area.w, 1, MAX_ZOOM) : 1;

	const isDefault = (a: Area): boolean =>
		!!natural &&
		Math.abs(a.w - maxW) < 1 &&
		Math.abs(a.x - (natural.w - a.w) / 2) < 1 &&
		Math.abs(a.y - (natural.h - a.h) / 2) < 1;

	const commit = (next: Area) => {
		if (!natural) return;
		if (isDefault(next)) {
			onChange(plain(url));
			return;
		}
		const fx = round4(next.x / natural.w);
		const fy = round4(next.y / natural.h);
		const fw = round4(next.w / natural.w);
		const fh = round4(next.h / natural.h);
		onChange(`${plain(url)}#df=${fx},${fy},${fw},${fh}`);
	};

	const moveTo = (from: Area, x: number, y: number) => {
		if (!natural) return;
		commit({
			...from,
			x: Math.round(clamp(x, 0, natural.w - from.w)),
			y: Math.round(clamp(y, 0, natural.h - from.h)),
		});
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (!area) return;
		const step = Math.max(1, Math.round(area.w * 0.01));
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
			<div
				role="group"
				aria-label="Detail framing. Drag or use the arrow keys to move the photo."
				tabIndex={0}
				className={`${FRAME} cursor-grab touch-none select-none ring-2 ring-primary active:cursor-grabbing focus-visible:outline-none focus-visible:ring-4`}
				style={{ aspectRatio: String(ratio) }}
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
				onPointerUp={() => {
					drag.current = null;
				}}
				onPointerCancel={() => {
					drag.current = null;
				}}>
				<img
					src={plain(url)}
					alt="Detail framing preview"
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
			<div className="flex max-w-[240px] items-center gap-3">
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
					disabled={!fractionsOf(url)}
					onClick={() => onChange(plain(url))}>
					Reset
				</Button>
			</div>
		</div>
	);
}

export default DetailPositioner;
