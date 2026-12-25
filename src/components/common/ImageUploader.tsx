import { useRef, useState } from "react";
import { Upload, X, Loader2, FileText, Link } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { uploadFile, type UploadFolder } from "@/lib/rest-client";
import { cn } from "@/lib/utils";

interface ImageUploaderProps {
	folder: UploadFolder;
	defaultUrls?: string[];
	onChange: (urls: string[]) => void;
	multiple?: boolean;
	accept?: string;
	label?: string;
	/**
	 * When set, show a per-image horizontal framing control (a slider) whose
	 * preview is this aspect ratio — the shape the website's product-page crop
	 * uses on mobile. The chosen position is stored on each URL as an `#ox=NN`
	 * fragment (object-position X %, 0–100); the browser ignores the fragment,
	 * and it travels with the URL through reordering/removal. 50 (centre) stores
	 * nothing. Keep in step with the storefront MobileCarousel frame.
	 */
	cropAspect?: number;
}

function isImage(url: string) {
	// Tolerate a trailing query (?…) or fragment (#ox=…) after the extension.
	return /\.(jpe?g|png|webp|gif|avif|heic|heif)(\?|#|$)/i.test(url) ||
		url.includes("res.cloudinary.com");
}

// ─── Per-image horizontal framing (#ox=NN) ───────────────────────────────────
const OX_FRAGMENT = /#ox=(\d{1,3})$/;
/** The stored object-position X % for a gallery URL (default 50 = centred). */
function getOffsetX(url: string): number {
	const m = url.match(OX_FRAGMENT);
	return m ? Math.min(100, Math.max(0, Number(m[1]))) : 50;
}
/** The URL without its framing fragment (its plain, servable form). */
function stripOffsetX(url: string): string {
	return url.replace(OX_FRAGMENT, "");
}
/** Set/clear the framing fragment; centre (50) stores nothing. */
function withOffsetX(url: string, pct: number): string {
	const clamped = Math.round(Math.min(100, Math.max(0, pct)));
	return clamped === 50 ? stripOffsetX(url) : `${stripOffsetX(url)}#ox=${clamped}`;
}

export default function ImageUploader({
	folder,
	defaultUrls = [],
	onChange,
	multiple = true,
	accept = "image/jpeg,image/png,image/webp,image/gif,application/pdf",
	label = "Upload files",
	cropAspect,
}: ImageUploaderProps) {
	const [urls, setUrls] = useState<string[]>(defaultUrls);
	const [uploading, setUploading] = useState(false);
	const [error, setError] = useState("");
	const [urlInput, setUrlInput] = useState("");
	const [showUrlInput, setShowUrlInput] = useState(false);
	const [dragIndex, setDragIndex] = useState<number | null>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const move = (from: number, to: number) => {
		if (from === to || to < 0 || to >= urls.length) return;
		const updated = [...urls];
		const [item] = updated.splice(from, 1);
		updated.splice(to, 0, item);
		setUrls(updated);
		onChange(updated);
	};

	const handleFiles = async (files: FileList | null) => {
		if (!files || files.length === 0) return;
		setUploading(true);
		setError("");
		const newUrls: string[] = [];
		try {
			for (const file of Array.from(files)) {
				const { url } = await uploadFile(file, folder);
				newUrls.push(url);
			}
			const updated = multiple ? [...urls, ...newUrls] : newUrls;
			setUrls(updated);
			onChange(updated);
		} catch (err: unknown) {
			setError(err instanceof Error ? err.message : "Upload failed");
		} finally {
			setUploading(false);
			if (inputRef.current) inputRef.current.value = "";
		}
	};

	const addUrl = () => {
		const trimmed = urlInput.trim();
		if (!trimmed) return;
		const updated = multiple ? [...urls, trimmed] : [trimmed];
		setUrls(updated);
		onChange(updated);
		setUrlInput("");
		setShowUrlInput(false);
	};

	const remove = (index: number) => {
		const updated = urls.filter((_, i) => i !== index);
		setUrls(updated);
		onChange(updated);
	};

	const setOffsetX = (index: number, pct: number) => {
		const updated = urls.map((u, i) => (i === index ? withOffsetX(u, pct) : u));
		setUrls(updated);
		onChange(updated);
	};

	return (
		<div className="space-y-2">
			{/* Thumbnails — drag to reorder; first image is the cover */}
			{urls.length > 0 && (
				<>
					<div className="flex flex-wrap gap-2">
						{urls.map((url, i) => (
							<div
								key={url + i}
								className={cn(
									"relative group cursor-move",
									dragIndex === i && "opacity-40",
								)}
								draggable
								onDragStart={() => setDragIndex(i)}
								onDragOver={(e) => e.preventDefault()}
								onDrop={() => { if (dragIndex !== null) move(dragIndex, i); setDragIndex(null); }}
								onDragEnd={() => setDragIndex(null)}>
								<img
									src={url}
									alt={`upload-${i}`}
									className="h-20 w-20 rounded-md object-cover border border-border bg-muted"
									onError={(e) => {
										const target = e.currentTarget;
										target.style.display = "none";
										const fallback = target.nextElementSibling as HTMLElement;
										if (fallback) fallback.style.display = "flex";
									}}
								/>
								<div className="h-20 w-20 rounded-md border border-border bg-muted flex-col items-center justify-center gap-1 hidden">
									<FileText className="h-6 w-6 text-muted-foreground" />
									<span className="text-[10px] text-muted-foreground truncate w-16 text-center px-1">
										{url.split("/").pop()?.slice(0, 12) ?? "file"}
									</span>
								</div>
								{i === 0 && (
									<span className="absolute bottom-0 inset-x-0 bg-primary/80 text-primary-foreground text-[9px] font-medium text-center rounded-b-md py-0.5">
										Cover
									</span>
								)}
								<button
									type="button"
									onClick={() => remove(i)}
									className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
									<X className="h-3 w-3" />
								</button>
							</div>
						))}
					</div>
					{urls.length > 1 && (
						<p className="text-[11px] text-muted-foreground">Drag to reorder — the first image is the cover.</p>
					)}
				</>
			)}

			{/* Per-image horizontal framing for the product-page crop */}
			{cropAspect && urls.some(isImage) && (
				<div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-3">
					<p className="text-[11px] text-muted-foreground">
						Detail framing — slide each photo so the bag sits centred in the product-page crop. The full photo is still shown on desktop; this only moves the mobile crop left/right.
					</p>
					<div className="flex flex-wrap gap-4">
						{urls.map((url, i) =>
							isImage(url) ? (
								<div key={url + i} className="space-y-1.5">
									<div
										className="relative w-[110px] overflow-hidden rounded-md border border-border bg-muted"
										style={{ aspectRatio: String(cropAspect) }}>
										<img
											src={stripOffsetX(url)}
											alt={`frame-${i}`}
											className="h-full w-full object-cover"
											style={{ objectPosition: `${getOffsetX(url)}% 50%` }}
										/>
										{i === 0 && (
											<span className="absolute bottom-0 inset-x-0 bg-primary/80 text-primary-foreground text-[9px] font-medium text-center py-0.5">
												Cover
											</span>
										)}
									</div>
									<Slider
										aria-label={`Horizontal position for image ${i + 1}`}
										min={0}
										max={100}
										step={1}
										value={[getOffsetX(url)]}
										onValueChange={([v]) => setOffsetX(i, v)}
										className="w-[110px]"
									/>
								</div>
							) : null,
						)}
					</div>
				</div>
			)}

			{/* URL input (shown when toggled) */}
			{showUrlInput && (
				<div className="flex gap-2">
					<Input
						value={urlInput}
						onChange={(e) => setUrlInput(e.target.value)}
						placeholder="Paste image URL..."
						className="h-8 text-xs"
						onKeyDown={(e) => {
							if (e.key === "Enter") { e.preventDefault(); addUrl(); }
							if (e.key === "Escape") { setShowUrlInput(false); setUrlInput(""); }
						}}
						autoFocus
					/>
					<Button type="button" size="sm" className="h-8 text-xs shrink-0" onClick={addUrl}>
						Add
					</Button>
					<Button type="button" size="sm" variant="ghost" className="h-8 text-xs shrink-0"
						onClick={() => { setShowUrlInput(false); setUrlInput(""); }}>
						Cancel
					</Button>
				</div>
			)}

			{/* Buttons */}
			<div className="flex items-center gap-2 flex-wrap">
				<Button
					type="button"
					variant="outline"
					size="sm"
					disabled={uploading}
					onClick={() => inputRef.current?.click()}
					className="gap-2">
					{uploading ? (
						<Loader2 className="h-4 w-4 animate-spin" />
					) : (
						<Upload className="h-4 w-4" />
					)}
					{uploading ? "Uploading…" : label}
				</Button>

				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="gap-2 text-muted-foreground"
					onClick={() => setShowUrlInput((v) => !v)}>
					<Link className="h-4 w-4" />
					Paste URL
				</Button>

				{urls.length > 0 && (
					<span className="text-xs text-muted-foreground">
						{urls.length} file{urls.length !== 1 ? "s" : ""}
					</span>
				)}
			</div>

			{error && <p className="text-xs text-destructive">{error}</p>}

			<input
				ref={inputRef}
				type="file"
				accept={accept}
				multiple={multiple}
				className="hidden"
				onChange={(e) => handleFiles(e.target.files)}
			/>
		</div>
	);
}
