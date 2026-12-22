import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Images, Upload, Loader2, RotateCcw } from "lucide-react";
import type { EmailImageSlot } from "@/types/models";
import { restApi, uploadFile } from "@/lib/rest-client";
import { useNotice } from "@/components/common/NoticeDialog";

// One upload/reset tile per editable email image slot. The file is uploaded via
// the shared /api/upload endpoint, then its URL is saved against the slot.
function SlotCard({
	slot,
	onChanged,
	notify,
}: {
	slot: EmailImageSlot;
	onChanged: (images: EmailImageSlot[]) => void;
	notify: ReturnType<typeof useNotice>["notify"];
}) {
	const [busy, setBusy] = useState(false);
	const inputRef = useRef<HTMLInputElement>(null);

	const handleFile = async (file: File | undefined) => {
		if (!file) return;
		setBusy(true);
		try {
			const { url } = await uploadFile(file, "banners");
			const res = await restApi.emailImages.update(slot.slug, url);
			onChanged(res.images);
			notify({ title: "Image updated", message: `${slot.group} — ${slot.label} saved.` });
		} catch (err) {
			notify({
				title: "Upload failed",
				message: err instanceof Error ? err.message : "Could not update the image.",
			});
		} finally {
			setBusy(false);
			if (inputRef.current) inputRef.current.value = "";
		}
	};

	const handleReset = async () => {
		setBusy(true);
		try {
			const res = await restApi.emailImages.reset(slot.slug);
			onChanged(res.images);
			notify({ title: "Reverted", message: `${slot.label} reset to the default image.` });
		} catch (err) {
			notify({
				title: "Reset failed",
				message: err instanceof Error ? err.message : "Could not reset the image.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-2 rounded-lg border border-border p-3">
			<div className="relative">
				{slot.url ? (
					<img
						src={slot.url}
						alt={slot.label}
						className="aspect-square w-full rounded-md border border-border bg-muted object-cover"
					/>
				) : (
					<div className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/40 p-2 text-center">
						<Images className="h-5 w-5 text-muted-foreground" />
						<span className="text-[10px] leading-tight text-muted-foreground">
							Auto — uses the drop's own bags
						</span>
					</div>
				)}
				{busy && (
					<div className="absolute inset-0 flex items-center justify-center rounded-md bg-background/60">
						<Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
					</div>
				)}
			</div>
			<div className="flex items-center justify-between">
				<span className="text-sm font-medium">{slot.label}</span>
				<span
					className={`text-[10px] rounded px-1.5 py-0.5 ${
						slot.isCustom
							? "bg-primary/10 text-primary"
							: "bg-muted text-muted-foreground"
					}`}>
					{slot.isCustom ? "Custom" : slot.hasImage ? "Default" : "Auto"}
				</span>
			</div>
			<div className="flex items-center gap-2">
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="flex-1 gap-1.5"
					disabled={busy}
					onClick={() => inputRef.current?.click()}>
					<Upload className="h-3.5 w-3.5" />
					Replace
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					className="gap-1.5 text-muted-foreground"
					disabled={busy || !slot.isCustom}
					onClick={handleReset}
					title={slot.isCustom ? "Revert to the default image" : "Already the default"}>
					<RotateCcw className="h-3.5 w-3.5" />
				</Button>
			</div>
			<input
				ref={inputRef}
				type="file"
				accept="image/jpeg,image/png,image/webp"
				className="hidden"
				onChange={(e) => handleFile(e.target.files?.[0])}
			/>
		</div>
	);
}

export default function EmailImagesPage() {
	const { notify } = useNotice();
	const [images, setImages] = useState<EmailImageSlot[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState("");

	const load = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const res = await restApi.emailImages.getAll();
			setImages(res.images);
		} catch (err) {
			console.error("Failed to load email images", err);
			setError("Failed to load email images.");
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	// Group slots by their email (e.g. "Welcome email") so the page scales as
	// more emails become editable.
	const groups = useMemo(() => {
		const map = new Map<string, EmailImageSlot[]>();
		for (const img of images) {
			const list = map.get(img.group) ?? [];
			list.push(img);
			map.set(img.group, list);
		}
		return Array.from(map.entries());
	}, [images]);

	return (
		<AdminLayout>
			<PageHeader
				title="Email Images"
				description="Swap the product photos shown inside automated emails. Changes take effect on the next email sent."
			/>

			{loading ? (
				<div className="flex items-center gap-2 p-6 text-muted-foreground">
					<Loader2 className="h-4 w-4 animate-spin" /> Loading…
				</div>
			) : error ? (
				<div className="space-y-3 p-6">
					<p className="text-destructive">{error}</p>
					<Button onClick={() => void load()} variant="outline" size="sm">
						Retry
					</Button>
				</div>
			) : (
				<div className="space-y-6">
					{groups.map(([group, slots]) => (
						<Card key={group}>
							<CardHeader>
								<CardTitle className="flex items-center gap-2 text-base">
									<Images className="h-4 w-4" />
									{group}
								</CardTitle>
								<CardDescription>
									Upload a square photo (JPG, PNG or WebP). Non-square images are
									cropped to a square automatically.
								</CardDescription>
							</CardHeader>
							<CardContent>
								<div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
									{slots.map((slot) => (
										<SlotCard
											key={slot.slug}
											slot={slot}
											notify={notify}
											onChanged={setImages}
										/>
									))}
								</div>
							</CardContent>
						</Card>
					))}
				</div>
			)}
		</AdminLayout>
	);
}
