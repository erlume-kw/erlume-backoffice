import { useCallback, useEffect, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { ShieldCheck, Send, Mail, Users } from "lucide-react";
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

export default function PolicyUpdatePage() {
	const { confirm, notify } = useNotice();

	const [policy, setPolicy] = useState<string>("terms");
	const [noteEn, setNoteEn] = useState("");
	const [noteAr, setNoteAr] = useState("");
	const [testEmail, setTestEmail] = useState("");

	const [count, setCount] = useState<number | null>(null);
	const [sending, setSending] = useState(false);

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

	useEffect(() => {
		void loadCount();
	}, [loadCount]);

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

	return (
		<AdminLayout>
			<PageHeader
				title="Policy Update"
				description="Email account holders that a policy has changed"
				onRefresh={() => void loadCount()}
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

				{/* Test + send */}
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2 text-base">
							<Mail className="h-4 w-4 text-primary" /> Preview &amp; send
						</CardTitle>
						<CardDescription>Send yourself a test first, then send to everyone.</CardDescription>
					</CardHeader>
					<CardContent className="space-y-4">
						<div className="space-y-1.5">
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
						</div>

						<Button className="w-full" onClick={() => void handleSendAll()} disabled={sending}>
							<Send className="mr-2 h-4 w-4" />
							{sending ? "Working…" : `Send to all${count !== null ? ` (~${count.toLocaleString()})` : ""}`}
						</Button>
					</CardContent>
				</Card>
			</div>
		</AdminLayout>
	);
}
