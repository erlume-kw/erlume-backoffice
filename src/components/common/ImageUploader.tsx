import { useRef, useState } from "react";
import { Upload, X, Loader2, FileText, Link } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import DetailPositioner from "@/components/common/DetailPositioner";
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
	 * When set, show a "detail framing" positioner (grab + zoom, like the
	 * thumbnail) at this aspect ratio — the shape the website's product-page crop
	 * uses on mobile. Click a photo above to load it in. The crop is stored on the
	 * URL as a `#df=fx,fy,fw,fh` fragment (fractions of the natural image); the
	 * browser ignores the fragment and it travels with the URL through
	 * reordering/removal. Keep in step with the storefront MobileCarousel frame.
	 */
	cropAspect?: number;
}

function isImage(url: string) {
	// Tolerate a trailing query (?…) or fragment (#df=…) after the extension.
	return /\.(jpe?g|png|webp|gif|avif|heic|heif)(\?|#|$)/i.test(url) ||
		url.includes("res.cloudinary.com");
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
	const [framingIdx, setFramingIdx] = useState(0);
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

	const replaceAt = (index: number, url: string) => {
		const updated = urls.map((u, i) => (i === index ? url : u));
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
									onClick={() => { if (cropAspect && isImage(url)) setFramingIdx(i); }}
										className={cn("h-20 w-20 rounded-md object-cover border border-border bg-muted", cropAspect && isImage(url) && "cursor-pointer", cropAspect && isImage(url) && framingIdx === i && "ring-2 ring-primary ring-offset-1 ring-offset-background")}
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

			{/* Detail framing — one stage; click a photo above to position it */}
			{cropAspect && urls.some(isImage) && (() => {
				const idx = isImage(urls[framingIdx] ?? "") ? framingIdx : urls.findIndex(isImage);
				const url = urls[idx];
				return (
					<div className="space-y-2 rounded-md border border-border/60 bg-muted/30 p-3">
						<p className="text-[11px] text-muted-foreground">
							Detail framing — click a photo above, then drag to move it and use the slider to zoom, so the bag sits where you want in the mobile product-page crop. The full photo is still shown on desktop.
						</p>
						<DetailPositioner
							key={url.split("#")[0]}
							url={url}
							ratio={cropAspect}
							onChange={(next) => replaceAt(idx, next)}
						/>
					</div>
				);
			})()}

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
