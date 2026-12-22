import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { DataTable, Column } from "@/components/common/DataTable";
import { StatusBadge } from "@/components/common/StatusBadge";
import { DetailPanel } from "@/components/common/DetailPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { DatePicker } from "@/components/ui/date-picker";
import { Textarea } from "@/components/ui/textarea";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import ImageUploader from "@/components/common/ImageUploader";
import type { Drop, Item } from "@/types/models";
import { Zap, Calendar, EyeOff, Users } from "lucide-react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { restApi } from "@/lib/rest-client";
import { getEnumOptions, getEnumValues } from "@/lib/enums";
import { useResourceList } from "@/hooks/use-resource-list";
import { useNotice } from "@/components/common/NoticeDialog";

const DEFAULT_RELEASE_TIME = "12:00";

/** "HH:MM" (local) from a Date, for the time input. */
function toLocalTimeString(date: Date): string {
	return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Combine a picked date with a "HH:MM" time into one local Date. */
function combineDateTime(date: Date, time: string): Date {
	const [h, m] = time.split(":").map((n) => Number(n));
	const d = new Date(date);
	d.setHours(Number.isFinite(h) ? h : 0, Number.isFinite(m) ? m : 0, 0, 0);
	return d;
}

/** Date + time for display, e.g. "Jan 15, 2026, 12:00 PM". */
function formatReleaseDateTime(value: string | Date): string {
	return new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export default function DropsPage() {
	const { confirm, notify } = useNotice();
	const [search, setSearch] = useState("");
	const [selectedDrop, setSelectedDrop] = useState<Drop | null>(null);
	const [showForm, setShowForm] = useState(false);
	const [editingDrop, setEditingDrop] = useState<Drop | null>(null);
	const [formReleaseDate, setFormReleaseDate] = useState<Date | undefined>(undefined);
	const [formReleaseTime, setFormReleaseTime] = useState<string>(DEFAULT_RELEASE_TIME);
	const [formError, setFormError] = useState<string | null>(null);
	const [formBannerUrl, setFormBannerUrl] = useState<string[]>([]);

	// Item multi-select state
	const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
	const [originalDropItemIds, setOriginalDropItemIds] = useState<string[]>([]);
	const [itemSearch, setItemSearch] = useState("");

	// Bulk ops state
	const [selectedIds, setSelectedIds] = useState<string[]>([]);
	const [showBulkUpdate, setShowBulkUpdate] = useState(false);
	const [bulkDropStatus, setBulkDropStatus] = useState("");
	const [bulkLoading, setBulkLoading] = useState(false);

	// How many people get the "it's live" email if the viewed drop goes active
	// (wishlist + notify-me, deduped). Loaded when a drop is opened in the panel.
	const [notifyCount, setNotifyCount] = useState<number | null>(null);
	useEffect(() => {
		if (!selectedDrop) return;
		setNotifyCount(null);
		let cancelled = false;
		restApi.dropsExtra
			.notifyCount(selectedDrop._id)
			.then((r) => { if (!cancelled) setNotifyCount(r.count ?? 0); })
			.catch(() => { if (!cancelled) setNotifyCount(null); });
		return () => { cancelled = true; };
	}, [selectedDrop]);

	// Send yourself a test of this drop's emails ("it's live" + announcement) before going live.
	const [testEmail, setTestEmail] = useState("");
	const [testStatus, setTestStatus] = useState<string | null>(null);
	const [testSending, setTestSending] = useState(false);
	useEffect(() => { setTestStatus(null); }, [selectedDrop]);
	const handleSendTest = async () => {
		if (!selectedDrop) return;
		const email = testEmail.trim();
		if (!email.includes("@")) { setTestStatus("Enter a valid email address."); return; }
		setTestSending(true);
		setTestStatus(null);
		try {
			await restApi.dropsExtra.sendTest(selectedDrop._id, email);
			setTestStatus(`Test sent to ${email}.`);
		} catch {
			setTestStatus("Couldn't send the test. Try again.");
		} finally {
			setTestSending(false);
		}
	};

	// Standalone "announce to newsletter" for the viewed drop: either the whole
	// active subscriber list, or a picked subset. Separate from activation, so an
	// admin can re-announce or target a subset at any time.
	const [subscribers, setSubscribers] = useState<string[]>([]);
	const [subSelected, setSubSelected] = useState<Set<string>>(new Set());
	const [subSearch, setSubSearch] = useState("");
	const [announcing, setAnnouncing] = useState(false);
	useEffect(() => {
		if (!selectedDrop) return;
		setSubSelected(new Set());
		setSubSearch("");
		let cancelled = false;
		restApi.newsletter
			.getAll()
			.then((list) => {
				if (cancelled) return;
				const emails = (list ?? [])
					.map((s) => (s?.email ?? "").trim())
					.filter((e) => e.includes("@"));
				setSubscribers([...new Set(emails)]);
			})
			.catch(() => { if (!cancelled) setSubscribers([]); });
		return () => { cancelled = true; };
	}, [selectedDrop]);

	const filteredSubscribers = useMemo(() => {
		const q = subSearch.trim().toLowerCase();
		if (!q) return subscribers;
		return subscribers.filter((e) => e.toLowerCase().includes(q));
	}, [subscribers, subSearch]);

	const toggleSubscriber = (email: string, on: boolean) => {
		setSubSelected((prev) => {
			const next = new Set(prev);
			if (on) next.add(email);
			else next.delete(email);
			return next;
		});
	};

	const handleAnnounceAll = async () => {
		if (!selectedDrop) return;
		const n = subscribers.length;
		const ok = await confirm({
			title: "Announce to all subscribers?",
			message:
				`Email ~${n} newsletter subscriber(s) that “${selectedDrop.name}” just landed. ` +
				`Anyone already getting the personalized “it’s live” email is skipped. This can’t be undone.`,
			confirmText: "Announce to all",
			cancelText: "Cancel",
			destructive: true,
		});
		if (!ok) return;
		setAnnouncing(true);
		try {
			const res = await restApi.dropsExtra.announceNewsletter(selectedDrop._id);
			notify({
				title: "Announcement queued",
				message: `Queued for ${res.queued ?? n} subscriber(s). Delivery runs in the background.`,
			});
		} catch (err) {
			console.error("Announce failed", err);
			notify({ title: "Send failed", message: "Could not start the announcement. Try again." });
		} finally {
			setAnnouncing(false);
		}
	};

	const handleAnnounceSelected = async () => {
		if (!selectedDrop) return;
		const emails = [...subSelected];
		if (!emails.length) {
			notify({ title: "No subscribers picked", message: "Choose at least one address first." });
			return;
		}
		const n = emails.length;
		const ok = await confirm({
			title: `Announce to ${n} selected?`,
			message: `Email ${n} subscriber(s) that “${selectedDrop.name}” just landed. This can’t be undone.`,
			confirmText: `Announce to ${n}`,
			cancelText: "Cancel",
			destructive: true,
		});
		if (!ok) return;
		setAnnouncing(true);
		try {
			const res = await restApi.dropsExtra.announceNewsletter(selectedDrop._id, emails);
			notify({
				title: "Announcement queued",
				message: `Queued for ${res.queued ?? n} subscriber(s). Delivery runs in the background.`,
			});
		} catch (err) {
			console.error("Announce failed", err);
			notify({ title: "Send failed", message: "Could not start the announcement. Try again." });
		} finally {
			setAnnouncing(false);
		}
	};

	// Activation confirmation dialog. Shows both audiences and (for a single drop)
	// a checkbox to also announce "a new drop landed" to the whole newsletter list.
	const [activatePrompt, setActivatePrompt] = useState<
		{ ids: string[]; interest: number; newsletter: number } | null
	>(null);
	const [announceNewsletter, setAnnounceNewsletter] = useState(true);
	const activateResolver = useRef<((v: { ok: boolean; notify: boolean; ids: string[] }) => void) | null>(null);

	// Gather counts and open the dialog; resolves after the admin chooses.
	const requestActivate = async (
		ids: string[],
	): Promise<{ ok: boolean; notify: boolean; ids: string[] }> => {
		const activating = ids.filter((id) => drops.find((d) => d._id === id)?.status !== "active");
		if (!activating.length) return { ok: true, notify: false, ids: [] };
		let interest = 0;
		let newsletter = 0;
		for (const id of activating) {
			try {
				const r = await restApi.dropsExtra.notifyCount(id);
				interest += r.count ?? 0;
				newsletter = r.newsletterCount ?? newsletter;
			} catch { /* counts are best-effort */ }
		}
		// Newsletter announcement is offered only for a single drop, so bulk-activating
		// several drops never blasts the whole list multiple times.
		setAnnounceNewsletter(activating.length === 1);
		setActivatePrompt({ ids: activating, interest, newsletter });
		return new Promise((resolve) => { activateResolver.current = resolve; });
	};

	const settleActivate = (ok: boolean) => {
		const prompt = activatePrompt;
		const single = prompt?.ids.length === 1;
		activateResolver.current?.({
			ok,
			notify: ok && single && announceNewsletter,
			ids: prompt?.ids ?? [],
		});
		activateResolver.current = null;
		setActivatePrompt(null);
	};

	const loadDrops = useCallback(() => restApi.drops.getAll(), []);
	const loadDropStatus = useCallback(() => restApi.enums.getByCategory("dropStatus"), []);
	// The items list endpoint paginates (20/page, max 100), so a bare getAll()
	// returns only the 20 newest bags — far fewer than what's eligible for a drop.
	// Page through everything (limit 100) so the picker can see all approved/available bags.
	const loadItems = useCallback(async () => {
		const LIMIT = 100;
		const all: Item[] = [];
		for (let page = 1; page <= 50; page++) {
			const batch = (await restApi.items.getAll({ page, limit: LIMIT })) as Item[];
			if (!batch?.length) break;
			all.push(...batch);
			if (batch.length < LIMIT) break; // last page reached
		}
		return all;
	}, []);

	const { data: drops, loading, error, reload } = useResourceList(loadDrops);
	const { data: dropStatus, reload: reloadDropStatus } = useResourceList(loadDropStatus);
	const { data: items, reload: reloadItems } = useResourceList(loadItems);
	const handleRefresh = () => { void Promise.all([reload(), reloadDropStatus(), reloadItems()]); };

	const dropStatusValues = getEnumValues("dropStatus", dropStatus);
	const dropStatusOptions = getEnumOptions("dropStatus", dropStatusValues);

	const itemLabelById = useMemo(
		() =>
			new Map(
				items.map((item) => [
					item._id,
					[item.brandName, item.itemName].filter(Boolean).join(" · ") || item._id,
				]),
			),
		[items],
	);

	// Show bags that can go in a drop (approved or available) + whatever is
	// already in this drop (even if its status has since changed, e.g. sold).
	const eligibleItems = useMemo(
		() =>
			items.filter(
				(item) =>
					item.itemStatus === "approved" ||
					item.itemStatus === "available" ||
					selectedItemIds.includes(item._id),
			),
		[items, selectedItemIds],
	);

	const filteredItems = useMemo(() => {
		if (!itemSearch) return eligibleItems;
		const q = itemSearch.toLowerCase();
		return eligibleItems.filter((item) =>
			(itemLabelById.get(item._id) || "").toLowerCase().includes(q),
		);
	}, [eligibleItems, itemSearch, itemLabelById]);

	const filteredDrops = drops.filter(
		(drop) =>
			search === "" ||
			(drop.name ?? "").toLowerCase().includes(search.toLowerCase()),
	);

	const allFilteredDropIds = filteredDrops.map((d) => d._id);
	const allDropsSelected = allFilteredDropIds.length > 0 && allFilteredDropIds.every((id) => selectedIds.includes(id));

	const columns: Column<Drop>[] = [
		{
			key: "_select",
			header: (
				<Checkbox checked={allDropsSelected} onCheckedChange={(v) => { if (v) setSelectedIds(allFilteredDropIds); else setSelectedIds([]); }} />
			),
			render: (drop) => (
				<Checkbox checked={selectedIds.includes(drop._id)} onCheckedChange={(v) => { setSelectedIds((prev) => v ? [...prev, drop._id] : prev.filter((id) => id !== drop._id)); }} />
			),
		},
		{
			key: "name",
			header: "Drop",
			render: (drop) => (
				<div className="flex items-center gap-3">
					<div
						className={`p-2 rounded-lg ${drop.status === "active" ? "bg-success/10" : drop.status === "upcoming" ? "bg-primary/10" : "bg-muted"}`}>
						{drop.status === "hidden" ? (
							<EyeOff className="h-4 w-4 text-muted-foreground" />
						) : (
							<Zap
								className={`h-4 w-4 ${drop.status === "active" ? "text-success" : drop.status === "upcoming" ? "text-primary" : "text-muted-foreground"}`}
							/>
						)}
					</div>
					<div>
						<p className="font-medium text-foreground">{drop.name}</p>
						<p className="text-sm text-muted-foreground truncate max-w-[200px]">
							{drop.description}
						</p>
					</div>
				</div>
			),
		},
		{
			key: "status",
			header: "Status",
			render: (drop) => <StatusBadge status={drop.status} />,
		},
		{
			key: "releaseDate",
			header: "Release Date",
			render: (drop) => (
				<span className="text-muted-foreground">
					{formatReleaseDateTime(drop.releaseDate)}
				</span>
			),
		},
	];


	const openEditForm = async (drop: Drop) => {
		setEditingDrop(drop);
		setFormReleaseDate(drop.releaseDate ? new Date(drop.releaseDate) : undefined);
		setFormReleaseTime(drop.releaseDate ? toLocalTimeString(new Date(drop.releaseDate)) : DEFAULT_RELEASE_TIME);
		setFormBannerUrl(drop.bannerImageUrl ? [drop.bannerImageUrl] : []);
		setFormError(null);
		setItemSearch("");
		try {
			const dropItems = (await restApi.dropsExtra.getItems(drop._id)) as Item[];
			const ids = dropItems.map((i) => i._id);
			setSelectedItemIds(ids);
			setOriginalDropItemIds(ids);
		} catch {
			setSelectedItemIds([]);
			setOriginalDropItemIds([]);
		}
		setShowForm(true);
	};

	const openCreateForm = () => {
		setEditingDrop(null);
		setFormReleaseDate(undefined);
		setFormReleaseTime(DEFAULT_RELEASE_TIME);
		setFormBannerUrl([]);
		setSelectedItemIds([]);
		setOriginalDropItemIds([]);
		setItemSearch("");
		setFormError(null);
		setShowForm(true);
	};

	const closeForm = () => {
		setShowForm(false);
		setEditingDrop(null);
		setFormReleaseDate(undefined);
		setFormReleaseTime(DEFAULT_RELEASE_TIME);
		setFormBannerUrl([]);
		setSelectedItemIds([]);
		setOriginalDropItemIds([]);
		setItemSearch("");
		setFormError(null);
	};

	const handleBulkDelete = async () => {
		if (!selectedIds.length) return;
		setBulkLoading(true);
		try {
			await Promise.all(
				selectedIds.map((id) => restApi.dropsExtra.delete(id, { removeItems: true })),
			);
			setSelectedIds([]); await reload();
		} catch (err) { console.error("Bulk delete failed", err); }
		finally { setBulkLoading(false); }
	};

	const handleBulkUpdate = async () => {
		if (!selectedIds.length || !bulkDropStatus) return;
		let announceIds: string[] = [];
		if (bulkDropStatus === "active") {
			const res = await requestActivate(selectedIds);
			if (!res.ok) return;
			if (res.notify) announceIds = res.ids;
		}
		setBulkLoading(true);
		try {
			await Promise.all(selectedIds.map((id) => {
				const drop = drops.find((d) => d._id === id);
				if (!drop) return Promise.resolve();
				return restApi.drops.update(id, { ...drop, status: bulkDropStatus });
			}));
			for (const id of announceIds) {
				try { await restApi.dropsExtra.announceNewsletter(id); } catch (e) { console.error("Announce failed", e); }
			}
			setSelectedIds([]); setShowBulkUpdate(false); setBulkDropStatus("");
			await reload();
		} catch (err) { console.error("Bulk update failed", err); }
		finally { setBulkLoading(false); }
	};

	const handleDelete = async (id: string) => {
		try {
			await restApi.dropsExtra.delete(id, { removeItems: true });
			await reload();
		} catch (err) {
			console.error("Failed to delete drop", err);
		}
	};

	const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		setFormError(null);
		const formData = new FormData(event.currentTarget);
		const payload = {
			name: String(formData.get("name") || ""),
			nameAr: String(formData.get("nameAr") || ""),
			description: String(formData.get("description") || ""),
			descriptionAr: String(formData.get("descriptionAr") || ""),
			releaseDate: formReleaseDate ? combineDateTime(formReleaseDate, formReleaseTime).toISOString() : "",
			status: String(formData.get("status") || "upcoming"),
			bannerImageUrl: formBannerUrl[0] ?? undefined,
		};

		// Activating a drop fires the "it's live" email — confirm the audience first,
		// and optionally announce to the whole newsletter.
		let announceAfter = false;
		if (editingDrop && payload.status === "active" && editingDrop.status !== "active") {
			const res = await requestActivate([editingDrop._id]);
			if (!res.ok) return;
			announceAfter = res.notify;
		}

		try {
			let dropId: string;
			if (editingDrop) {
				await restApi.drops.update(editingDrop._id, payload);
				dropId = editingDrop._id;
			} else {
				const created = (await restApi.drops.create(payload)) as Drop;
				dropId = created._id;
			}

			if (announceAfter) {
				try { await restApi.dropsExtra.announceNewsletter(dropId); } catch (e) { console.error("Announce failed", e); }
			}

			// Sync items: add new, remove deselected
			const toAdd = selectedItemIds.filter((id) => !originalDropItemIds.includes(id));
			const toRemove = originalDropItemIds.filter((id) => !selectedItemIds.includes(id));

			if (toAdd.length > 0) {
				await restApi.dropsExtra.addItems(dropId, toAdd);
			}
			for (const itemId of toRemove) {
				await restApi.dropsExtra.removeItem(dropId, itemId);
			}

			await reload();
			closeForm();
		} catch (err) {
			const message = err instanceof Error ? err.message : "Failed to save drop";
			setFormError(message);
			console.error("Failed to save drop", err);
		}
	};

	return (
		<AdminLayout>
			<PageHeader
				title="Drops"
				description="Manage scheduled product drops and collections"
				searchValue={search}
				onSearchChange={setSearch}
				searchPlaceholder="Search drops..."
				onRefresh={handleRefresh}
				refreshing={loading}
				onAdd={openCreateForm}
				addLabel="Create Drop"
			/>

			<div className="p-6">
				{(loading || error) && (
					<div className="text-sm text-muted-foreground mb-3">
						{loading ? "Loading drops..." : ""}
						{error ? ` ${error}` : ""}
					</div>
				)}
				{selectedIds.length > 0 && (
					<div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 mb-2">
						<span className="text-xs font-medium text-muted-foreground">{selectedIds.length} selected</span>
						<div className="flex flex-wrap items-center gap-2 ml-auto">
							<Button variant="destructive" size="sm" className="h-8 text-xs" disabled={bulkLoading} onClick={() => void handleBulkDelete()}>Delete Selected</Button>
							<Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setShowBulkUpdate((v) => !v)}>{showBulkUpdate ? "Cancel" : "Bulk Update"}</Button>
							{showBulkUpdate && (
								<>
									<Select value={bulkDropStatus} onValueChange={setBulkDropStatus}><SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder="Set status" /></SelectTrigger><SelectContent>{dropStatusOptions.map(({ value, label }) => (<SelectItem key={value} value={value} className="text-xs">{label}</SelectItem>))}</SelectContent></Select>
									<Button size="sm" className="h-8 text-xs" disabled={bulkLoading || !bulkDropStatus} onClick={() => void handleBulkUpdate()}>{bulkLoading ? "Updating..." : "Apply"}</Button>
								</>
							)}
						</div>
					</div>
				)}
				<DataTable
					data={filteredDrops}
					columns={columns}
					keyExtractor={(drop) => drop._id}
					onView={(drop) => setSelectedDrop(drop)}
					onEdit={(drop) => void openEditForm(drop)}
					onDelete={(drop) => void handleDelete(drop._id)}
				/>
			</div>

			{/* View Drop Panel */}
			<DetailPanel
				open={!!selectedDrop}
				onClose={() => setSelectedDrop(null)}
				title="Drop Details"
				description={selectedDrop?.name}>
				{selectedDrop && (
					<div className="space-y-6">
						<div className="flex items-center gap-4">
							<div
								className={`p-3 rounded-lg ${selectedDrop.status === "active" ? "bg-success/10" : selectedDrop.status === "hidden" ? "bg-muted" : "bg-primary/10"}`}>
								{selectedDrop.status === "hidden" ? (
									<EyeOff className="h-6 w-6 text-muted-foreground" />
								) : (
									<Zap
										className={`h-6 w-6 ${selectedDrop.status === "active" ? "text-success" : "text-primary"}`}
									/>
								)}
							</div>
							<div>
								<h3 className="text-lg font-semibold">{selectedDrop.name}</h3>
								<StatusBadge status={selectedDrop.status} />
							</div>
						</div>
						<p className="text-muted-foreground">
							{selectedDrop.description || "—"}
						</p>
						{(selectedDrop.nameAr || selectedDrop.descriptionAr) && (
							<div className="space-y-1 rounded-lg bg-muted/30 p-3" dir="rtl">
								{selectedDrop.nameAr && <p className="font-semibold">{selectedDrop.nameAr}</p>}
								{selectedDrop.descriptionAr && (
									<p className="text-muted-foreground">{selectedDrop.descriptionAr}</p>
								)}
							</div>
						)}
						<div className="grid grid-cols-2 gap-4">
							<div className="p-3 bg-muted/30 rounded-lg col-span-2">
								<div className="flex items-center gap-2 mb-1">
									<Calendar className="h-4 w-4 text-muted-foreground" />
									<span className="text-sm text-muted-foreground">
										Release Date
									</span>
								</div>
								<p className="font-medium">
									{formatReleaseDateTime(selectedDrop.releaseDate)}
								</p>
							</div>
							<div className="p-3 bg-muted/30 rounded-lg col-span-2">
								<div className="flex items-center gap-2 mb-1">
									<Users className="h-4 w-4 text-muted-foreground" />
									<span className="text-sm text-muted-foreground">
										{selectedDrop.status === "active" ? "Contacted when it went live" : "Will be emailed when live"}
									</span>
								</div>
								<p className="font-medium">
									{notifyCount === null ? "…" : `~${notifyCount.toLocaleString()} ${notifyCount === 1 ? "person" : "people"}`}
								</p>
								<p className="mt-1 text-xs text-muted-foreground">Wishlisted or asked to be notified (deduped).</p>
							</div>
						</div>

						{/* Send yourself a test of both drop emails before activating. */}
						<div className="p-3 bg-muted/30 rounded-lg space-y-2">
							<Label htmlFor="drop-test-email" className="text-sm">Send a test email</Label>
							<p className="text-xs text-muted-foreground">
								Sends both the "It's live" and the "A new drop landed" emails for this drop to one address.
							</p>
							<div className="flex gap-2">
								<Input
									id="drop-test-email"
									type="email"
									placeholder="you@erlume.com.kw"
									value={testEmail}
									onChange={(e) => setTestEmail(e.target.value)}
								/>
								<Button
									variant="outline"
									disabled={testSending}
									onClick={() => void handleSendTest()}>
									{testSending ? "Sending…" : "Send test"}
								</Button>
							</div>
							{testStatus && <p className="text-xs text-muted-foreground">{testStatus}</p>}
						</div>

						{/* Announce "a new drop landed" to the newsletter — all subscribers or a picked subset. */}
						<div className="p-3 bg-muted/30 rounded-lg space-y-3">
							<div>
								<Label className="text-sm">Announce to newsletter</Label>
								<p className="text-xs text-muted-foreground">
									Sends the general “a new drop just landed” email. Send to everyone, or pick a subset.
								</p>
							</div>

							<Button
								variant="outline"
								className="w-full"
								disabled={announcing}
								onClick={() => void handleAnnounceAll()}>
								{announcing
									? "Working…"
									: `Announce to all${subscribers.length ? ` (~${subscribers.length.toLocaleString()})` : ""}`}
							</Button>

							<div className="space-y-2">
								<div className="flex items-center justify-between">
									<Label className="text-sm">Choose subscribers</Label>
									<span className="text-xs text-muted-foreground">{subSelected.size} selected</span>
								</div>
								<Input
									value={subSearch}
									onChange={(e) => setSubSearch(e.target.value)}
									placeholder="Search by email…"
								/>
								<div className="border border-input rounded-md p-3 max-h-56 overflow-y-auto space-y-1.5 bg-background">
									{subscribers.length === 0 && (
										<p className="text-sm text-muted-foreground">No active subscribers.</p>
									)}
									{subscribers.length > 0 && filteredSubscribers.length === 0 && (
										<p className="text-sm text-muted-foreground">No addresses match your search.</p>
									)}
									{filteredSubscribers.slice(0, 500).map((email) => (
										<label
											key={email}
											className="flex items-center gap-3 text-sm text-foreground cursor-pointer">
											<Checkbox
												checked={subSelected.has(email)}
												onCheckedChange={(v) => toggleSubscriber(email, v === true)}
											/>
											<span className="truncate">{email}</span>
										</label>
									))}
									{filteredSubscribers.length > 500 && (
										<p className="pt-1 text-xs text-muted-foreground">
											Showing first 500 of {filteredSubscribers.length.toLocaleString()}. Search to narrow down.
										</p>
									)}
								</div>
								<Button
									variant="secondary"
									className="w-full"
									disabled={announcing || subSelected.size === 0}
									onClick={() => void handleAnnounceSelected()}>
									{announcing ? "Working…" : `Announce to selected (${subSelected.size})`}
								</Button>
							</div>
						</div>

						<Button
							variant="outline"
							className="w-full"
							onClick={() => {
								void openEditForm(selectedDrop);
								setSelectedDrop(null);
							}}>
							Edit Drop
						</Button>
					</div>
				)}
			</DetailPanel>

			{/* Add/Edit Drop Form */}
			<DetailPanel
				open={showForm}
				onClose={closeForm}
				title={editingDrop ? "Edit Drop" : "Create Drop"}
				type="dialog"
				size="md">
				<form className="space-y-4" onSubmit={handleSubmit}>
					<div className="space-y-2">
						<Label htmlFor="name">Name</Label>
						<Input
							id="name"
							name="name"
							defaultValue={editingDrop?.name}
							placeholder="Enter drop name"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="nameAr">Arabic name (optional)</Label>
						<Input
							id="nameAr"
							name="nameAr"
							dir="rtl"
							defaultValue={editingDrop?.nameAr}
							placeholder="الاسم بالعربية"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="description">Description</Label>
						<Textarea
							id="description"
							name="description"
							defaultValue={editingDrop?.description}
							placeholder="Enter description"
							rows={3}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="descriptionAr">Arabic description (optional)</Label>
						<Textarea
							id="descriptionAr"
							name="descriptionAr"
							dir="rtl"
							defaultValue={editingDrop?.descriptionAr}
							placeholder="الوصف بالعربية"
							rows={3}
						/>
					</div>
					<div className="space-y-2">
						<Label>Banner Image</Label>
						<ImageUploader
							folder="drops"
							defaultUrls={formBannerUrl}
							onChange={setFormBannerUrl}
							multiple={false}
							accept="image/jpeg,image/png,image/webp"
							label="Upload banner"
						/>
					</div>
					<div className="grid grid-cols-2 gap-4">
						<div className="space-y-2">
							<Label>Release date &amp; time</Label>
							<div className="flex gap-2">
								<div className="flex-1">
									<DatePicker
										value={formReleaseDate}
										onChange={setFormReleaseDate}
										placeholder="Select date"
									/>
								</div>
								<Input
									type="time"
									value={formReleaseTime}
									onChange={(e) => setFormReleaseTime(e.target.value)}
									className="w-[7.5rem]"
									aria-label="Release time"
								/>
							</div>
						</div>
						<div className="space-y-2">
							<Label htmlFor="status">Status</Label>
							<Select
								defaultValue={editingDrop?.status || dropStatusValues[0]}
								onValueChange={(value) => {
									const field = document.querySelector<HTMLInputElement>(
										'input[name="status"]',
									);
									if (field) field.value = value;
								}}>
								<SelectTrigger>
									<SelectValue placeholder="Select status" />
								</SelectTrigger>
								<SelectContent>
									{dropStatusOptions.map(({ value, label }) => (
										<SelectItem key={value} value={value}>
											{label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<input
								type="hidden"
								name="status"
								defaultValue={editingDrop?.status || dropStatusValues[0]}
							/>
						</div>
					</div>

					{/* Items multi-select */}
					<div className="space-y-2">
						<Label>
							Bags{" "}
							{selectedItemIds.length > 0 && (
								<span className="text-muted-foreground font-normal">
									({selectedItemIds.length} selected)
								</span>
							)}
						</Label>
						<Input
							value={itemSearch}
							onChange={(e) => setItemSearch(e.target.value)}
							placeholder="Search bags..."
						/>
						<div className="border border-input rounded-md p-3 max-h-56 overflow-y-auto space-y-2">
							{filteredItems.length === 0 && (
								<p className="text-sm text-muted-foreground">
									{itemSearch
										? "No bags match your search."
										: "No approved or available bags."}
								</p>
							)}
							{filteredItems.map((item) => (
								<label
									key={item._id}
									className="flex items-center gap-3 text-sm text-foreground cursor-pointer">
									<Checkbox
										checked={selectedItemIds.includes(item._id)}
										onCheckedChange={(checked) => {
											setSelectedItemIds((prev) =>
												checked
													? prev.includes(item._id)
														? prev
														: [...prev, item._id]
													: prev.filter((id) => id !== item._id),
											);
										}}
									/>
									<span className="truncate">
										{itemLabelById.get(item._id)}
									</span>
									<StatusBadge
										status={item.itemStatus}
										className="ml-auto shrink-0 text-xs"
									/>
								</label>
							))}
						</div>
					</div>

					{formError && (
						<p className="text-sm text-destructive">{formError}</p>
					)}

					<div className="flex gap-3 pt-4">
						<Button
							type="button"
							variant="outline"
							className="flex-1"
							onClick={closeForm}>
							Cancel
						</Button>
						<Button type="submit" className="flex-1">
							{editingDrop ? "Save Changes" : "Create Drop"}
						</Button>
					</div>
				</form>
			</DetailPanel>

			{/* Activation confirm — audience counts + optional newsletter announcement */}
			<AlertDialog open={activatePrompt !== null} onOpenChange={(o) => { if (!o) settleActivate(false); }}>
				<AlertDialogContent className="max-w-md gap-3 p-5">
					<AlertDialogTitle className="text-base">
						{activatePrompt && activatePrompt.ids.length > 1
							? `Activate ${activatePrompt.ids.length} drops?`
							: "Activate drop?"}
					</AlertDialogTitle>
					<AlertDialogDescription className="text-[13px] leading-snug">
						Going live will email ~{activatePrompt?.interest ?? 0}{" "}
						{(activatePrompt?.interest ?? 0) === 1 ? "person" : "people"} who wishlisted or asked to be
						notified about {activatePrompt && activatePrompt.ids.length > 1 ? "these drops'" : "this drop's"}{" "}
						items (the personalized “It’s live” email). This can’t be undone.
					</AlertDialogDescription>
					{activatePrompt?.ids.length === 1 && (
						<label className="flex items-start gap-2 rounded-md border border-border p-2.5 cursor-pointer">
							<Checkbox
								checked={announceNewsletter}
								onCheckedChange={(v) => setAnnounceNewsletter(v === true)}
								className="mt-0.5"
							/>
							<span className="text-[13px] leading-snug">
								Also announce to all ~{activatePrompt?.newsletter ?? 0} newsletter subscribers (the general
								“a new drop just landed” email).
							</span>
						</label>
					)}
					<AlertDialogFooter className="flex-row justify-end gap-2 sm:space-x-0">
						<AlertDialogCancel className="mt-0 h-8 px-4 text-sm" onClick={() => settleActivate(false)}>
							Cancel
						</AlertDialogCancel>
						<AlertDialogAction className="h-8 px-4 text-sm" onClick={() => settleActivate(true)}>
							Activate &amp; email
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</AdminLayout>
	);
}
