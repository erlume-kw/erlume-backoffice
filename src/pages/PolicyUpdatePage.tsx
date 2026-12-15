import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ShieldCheck, Send, Mail, Users, ListChecks } from "lucide-react";
import { restApi } from "@/lib/rest-client";
import { useNotice } from "@/components/common/NoticeDialog";

// Must match the backend's POLICY_KINDS (notifications.ts).
const POLICIES = [
	{ value: "terms", label: "Terms & Conditions" },
	{ value: "privacy", label: "Privacy Policy" },
	{ value: "returns", label: "Returns Policy" },
	{ value: "cookies", label: "Cookies Policy" },
	{ value: "seller", label: "Seller Policy" },
	{ value: "all", label: "All policies" },
] as const;

type Recipient = { email: string; roles: string[]; newsletter: boolean; joined: string | null };

export default function PolicyUpdatePage() {
	const { confirm, notify } = useNotice();

	const [policy, setPolicy] = useState<string>("terms");
	const [noteEn, setNoteEn] = useState("");
	const [noteAr, setNoteAr] = useState("");
	const [testEmail, setTestEmail] = useState("");

	const [count, setCount] = useState<number | null>(null);
	const [sending, setSending] = useState(false);

	// Recipient picker: the full account-holder list, the current selection
	// (by email), and a search filter for the individual list.
	const [recipients, setRecipients] = useState<Recipient[]>([]);
	const [selected, setSelected] = useState<Set<string>>(new Set());
	const [recipientSearch, setRecipientSearch] = useState("");
	// "Joined" filter: inclusive month range as "YYYY-MM" strings ("" = open end).
	const [joinedFrom, setJoinedFrom] = useState("");
	const [joinedTo, setJoinedTo] = useState("");

	const policyLabel = POLICIES.find((p) => p.value === policy)?.label ?? policy;

	const loadCount = useCallback(async () => {
		try {
			const res = await restApi.policyAnnouncement.getCount();
			setCount(res.count ?? 0);
		} catch (err) {
			console.error("Failed to load recipient count", err);
			setCount(null);
		}
	}, []);

	const loadRecipients = useCallback(async () => {
		try {
			const res = await restApi.policyAnnouncement.getRecipients();
			setRecipients(res.recipients ?? []);
		} catch (err) {
			console.error("Failed to load recipients", err);
			setRecipients([]);
		}
	}, []);

	useEffect(() => {
		void loadCount();
		void loadRecipients();
	}, [loadCount, loadRecipients]);

	// Does a recipient fall inside the selected "joined" month range? Accounts with
	// an unknown join date (null) are excluded as soon as any bound is set, since we
	// can't confirm they belong in the range.
	const passesJoined = useCallback(
		(r: Recipient) => {
			if (!joinedFrom && !joinedTo) return true;
			if (!r.joined) return false;
			const ym = r.joined.slice(0, 7); // "YYYY-MM"
			if (joinedFrom && ym < joinedFrom) return false;
			if (joinedTo && ym > joinedTo) return false;
			return true;
		},
		[joinedFrom, joinedTo],
	);

	// Recipients within the joined range. Everything below (segments, individual
	// list, "select all") operates on this set, so the date filter scopes selection.
	const dateFiltered = useMemo(() => recipients.filter(passesJoined), [recipients, passesJoined]);

	// Segment → the set of member emails it covers (within the joined range).
	const segments = useMemo(() => {
		const isSeller = (r: Recipient) => r.roles.includes("seller");
		return {
			all: dateFiltered.map((r) => r.email),
			sellers: dateFiltered.filter(isSeller).map((r) => r.email),
			buyers: dateFiltered.filter((r) => !isSeller(r)).map((r) => r.email),
			newsletter: dateFiltered.filter((r) => r.newsletter).map((r) => r.email),
		};
	}, [dateFiltered]);

	const segmentFullySelected = (members: string[]) =>
		members.length > 0 && members.every((e) => selected.has(e));

	const toggleSegment = (members: string[]) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (members.length > 0 && members.every((e) => next.has(e))) {
				for (const e of members) next.delete(e);
			} else {
				for (const e of members) next.add(e);
			}
			return next;
		});
	};

	const toggleOne = (email: string, on: boolean) => {
		setSelected((prev) => {
			const next = new Set(prev);
			if (on) next.add(email);
			else next.delete(email);
			return next;
		});
	};

	const filteredRecipients = useMemo(() => {
		const q = recipientSearch.trim().toLowerCase();
		if (!q) return dateFiltered;
		return dateFiltered.filter((r) => r.email.toLowerCase().includes(q));
	}, [dateFiltered, recipientSearch]);

	const payload = () => ({
		policy,
		noteEn: noteEn.trim() || undefined,
		noteAr: noteAr.trim() || undefined,
	});

	const handleSendTest = async () => {
		const email = testEmail.trim();
		if (!email.includes("@")) {
			notify({ title: "Add a test address", message: "Enter a valid email to send yourself a preview." });
			return;
		}
		setSending(true);
		try {
			await restApi.policyAnnouncement.send({ ...payload(), testEmail: email });
			notify({ title: "Test sent", message: `A preview of the “${policyLabel}” update was sent to ${email}.` });
		} catch (err) {
			console.error("Test send failed", err);
			notify({ title: "Test failed", message: "Could not send the test email. Check the console and try again." });
		} finally {
			setSending(false);
		}
	};

	const handleSendAll = async () => {
		const n = count ?? 0;
		const ok = await confirm({
			title: "Send to all account holders?",
			message:
				`This will email approximately ${n} ${n === 1 ? "person" : "people"} that the ${policyLabel} ` +
				`${policy === "all" ? "have" : "has"} been updated. This can’t be undone. Send a test to yourself first if you haven’t.`,
			confirmText: "Send to all",
			cancelText: "Cancel",
			destructive: true,
		});
		if (!ok) return;

		setSending(true);
		try {
			const res = await restApi.policyAnnouncement.send(payload());
			notify({
				title: "Announcement sent",
				message: `Queued the “${policyLabel}” update for ${res.queued ?? n} recipient(s). Delivery runs in the background.`,
			});
		} catch (err) {
			console.error("Announcement send failed", err);
			notify({ title: "Send failed", message: "Could not start the announcement. Check the console and try again." });
		} finally {
			setSending(false);
		}
	};

	const handleSendSelected = async () => {
		const emails = [...selected];
		if (!emails.length) {
			notify({ title: "No recipients picked", message: "Choose at least one segment or address first." });
			return;
		}
		const n = emails.length;
		const ok = await confirm({
			title: `Send to ${n} selected recipient${n === 1 ? "" : "s"}?`,
			message:
				`This will email ${n} ${n === 1 ? "person" : "people"} that the ${policyLabel} ` +
				`${policy === "all" ? "have" : "has"} been updated. This can’t be undone.`,
			confirmText: `Send to ${n}`,
			cancelText: "Cancel",
			destructive: true,
		});
		if (!ok) return;

		setSending(true);
		try {
			const res = await restApi.policyAnnouncement.send({ ...payload(), emails });
			notify({
				title: "Announcement sent",
				message: `Queued the “${policyLabel}” update for ${res.queued ?? n} recipient(s). Delivery runs in the background.`,
			});
		} catch (err) {
			console.error("Selected send failed", err);
			notify({ title: "Send failed", message: "Could not start the announcement. Check the console and try again." });
		} finally {
			setSending(false);
		}
	};

	const segmentDefs: Array<{ key: keyof typeof segments; label: string }> = [
		{ key: "all", label: "All account holders" },
		{ key: "sellers", label: "Sellers" },
		{ key: "buyers", label: "Buyers" },
		{ key: "newsletter", label: "Newsletter subscribers" },
	];

	return (
		<AdminLayout>
			<PageHeader
				title="Policy Update"
				description="Email account holders that a policy has changed"
				onRefresh={() => {
					void loadCount();
					void loadRecipients();
				}}
			/>
			<div className="mx-auto w-full max-w-2xl p-4 sm:p-6 space-y-4">
				{/* Recipients */}
				<Card>
					<CardContent className="flex items-center gap-3 py-4">
						<div className="p-2 rounded-lg bg-primary/10">
							<Users className="h-5 w-5 text-primary" />
						</div>
						<div>
							<div className="text-sm text-muted-foreground">Recipients</div>
							<div className="text-lg font-semibold text-foreground">
								{count === null ? "—" : `~${count.toLocaleString()} account holder${count === 1 ? "" : "s"}`}
							</div>
						</div>
					</CardContent>
				</Card>

				{/* Compose */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<ShieldCheck className="h-4 w-4 text-primary" /> Compose announcement
						</CardTitle>
						<CardDescription>
							Pick the policy that changed. The email links to the live policy page in the recipient’s
							language; an optional note is shown under the intro.
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="space-y-1.5">
							<Label htmlFor="policy">Policy</Label>
							<Select value={policy} onValueChange={setPolicy}>
								<SelectTrigger id="policy" className="w-full">
									<SelectValue placeholder="Select a policy" />
								</SelectTrigger>
								<SelectContent>
									{POLICIES.map((p) => (
										<SelectItem key={p.value} value={p.value}>
											{p.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</div>

						<div className="space-y-1.5">
							<Label htmlFor="noteEn">Extra note — English (optional)</Label>
							<Textarea
								id="noteEn"
								value={noteEn}
								onChange={(e) => setNoteEn(e.target.value)}
								placeholder="e.g. The main change is a shorter returns window."
								rows={2}
							/>
						</div>

						<div className="space-y-1.5">
							<Label htmlFor="noteAr">Extra note — Arabic (optional)</Label>
							<Textarea
								id="noteAr"
								value={noteAr}
								onChange={(e) => setNoteAr(e.target.value)}
								placeholder="ملاحظة إضافية بالعربية (اختياري)"
								dir="rtl"
								rows={2}
							/>
						</div>
					</CardContent>
				</Card>

				{/* Test */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<Mail className="h-4 w-4 text-primary" /> Preview
						</CardTitle>
						<CardDescription>Send yourself a test first to check how it looks.</CardDescription>
					</CardHeader>
					<CardContent className="space-y-1.5">
						<Label htmlFor="testEmail">Test address</Label>
						<div className="flex gap-2">
							<Input
								id="testEmail"
								type="email"
								value={testEmail}
								onChange={(e) => setTestEmail(e.target.value)}
								placeholder="you@erlume.com.kw"
							/>
							<Button variant="outline" onClick={() => void handleSendTest()} disabled={sending}>
								Send test
							</Button>
						</div>
					</CardContent>
				</Card>

				{/* Send to everyone */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<Send className="h-4 w-4 text-primary" /> Send to everyone
						</CardTitle>
						<CardDescription>
							Email every account holder at once. Use the picker below instead if you only want a subset.
						</CardDescription>
					</CardHeader>
					<CardContent>
						<Button className="w-full" onClick={() => void handleSendAll()} disabled={sending}>
							<Send className="mr-2 h-4 w-4" />
							{sending ? "Working…" : `Send to all${count !== null ? ` (~${count.toLocaleString()})` : ""}`}
						</Button>
					</CardContent>
				</Card>

				{/* Choose recipients */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<ListChecks className="h-4 w-4 text-primary" /> Choose recipients
						</CardTitle>
						<CardDescription>
							Tick a segment to select everyone in it, or pick individual addresses. Then send to just
							the people you selected.
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						{/* Joined filter */}
						<div className="space-y-2 rounded-md border border-border p-3">
							<div className="flex items-center justify-between">
								<Label className="text-sm">Joined between</Label>
								{(joinedFrom || joinedTo) && (
									<span className="text-xs text-muted-foreground">
										{dateFiltered.length.toLocaleString()} of {recipients.length.toLocaleString()} match
									</span>
								)}
							</div>
							<div className="flex items-center gap-2">
								<Input
									type="month"
									value={joinedFrom}
									max={joinedTo || undefined}
									onChange={(e) => setJoinedFrom(e.target.value)}
									aria-label="Joined from month"
								/>
								<span className="text-muted-foreground text-sm">to</span>
								<Input
									type="month"
									value={joinedTo}
									min={joinedFrom || undefined}
									onChange={(e) => setJoinedTo(e.target.value)}
									aria-label="Joined to month"
								/>
							</div>
							<p className="text-xs text-muted-foreground">
								Leave a side empty for an open end. Narrows the segments and list below — e.g. set a recent
								month to reach only newer account holders. Accounts with no recorded join date are excluded
								once a range is set.
							</p>
							{(joinedFrom || joinedTo) && (
								<Button
									variant="ghost"
									size="sm"
									className="h-7 px-2 text-xs"
									onClick={() => {
										setJoinedFrom("");
										setJoinedTo("");
									}}>
									Clear date filter
								</Button>
							)}
						</div>

						{/* Segments */}
						<div className="grid grid-cols-2 gap-2">
							{segmentDefs.map(({ key, label }) => {
								const members = segments[key];
								return (
									<label
										key={key}
										className="flex items-center gap-2 rounded-md border border-border p-2.5 cursor-pointer text-sm">
										<Checkbox
											checked={segmentFullySelected(members)}
											onCheckedChange={() => toggleSegment(members)}
											disabled={members.length === 0}
										/>
										<span className="flex-1">{label}</span>
										<span className="text-xs text-muted-foreground">{members.length}</span>
									</label>
								);
							})}
						</div>

						{/* Individual list */}
						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<Label className="text-sm">Individual addresses</Label>
								<span className="text-xs text-muted-foreground">{selected.size} selected</span>
							</div>
							<Input
								value={recipientSearch}
								onChange={(e) => setRecipientSearch(e.target.value)}
								placeholder="Search by email…"
							/>
							<div className="border border-input rounded-md p-3 max-h-64 overflow-y-auto space-y-1.5">
								{recipients.length === 0 && (
									<p className="text-sm text-muted-foreground">No account holders loaded.</p>
								)}
								{recipients.length > 0 && filteredRecipients.length === 0 && (
									<p className="text-sm text-muted-foreground">No addresses match your filters.</p>
								)}
								{filteredRecipients.slice(0, 500).map((r) => (
									<label
										key={r.email}
										className="flex items-center gap-3 text-sm text-foreground cursor-pointer">
										<Checkbox
											checked={selected.has(r.email)}
											onCheckedChange={(v) => toggleOne(r.email, v === true)}
										/>
										<span className="truncate">{r.email}</span>
										{r.roles.includes("seller") && (
											<span className="ml-auto shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
												Seller
											</span>
										)}
									</label>
								))}
								{filteredRecipients.length > 500 && (
									<p className="pt-1 text-xs text-muted-foreground">
										Showing first 500 of {filteredRecipients.length.toLocaleString()}. Search to narrow
										down.
									</p>
								)}
							</div>
							{selected.size > 0 && (
								<Button
									variant="ghost"
									size="sm"
									className="h-7 px-2 text-xs"
									onClick={() => setSelected(new Set())}>
									Clear selection
								</Button>
							)}
						</div>

						<Button
							className="w-full"
							variant="secondary"
							onClick={() => void handleSendSelected()}
							disabled={sending || selected.size === 0}>
							<Send className="mr-2 h-4 w-4" />
							{sending ? "Working…" : `Send to selected (${selected.size})`}
						</Button>
					</CardContent>
				</Card>
			</div>
		</AdminLayout>
	);
}
