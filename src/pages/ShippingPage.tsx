import { useCallback, useEffect, useMemo, useState } from "react";
import { AdminLayout } from "@/components/layout/AdminLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { Truck, Plus, Trash2 } from "lucide-react";
import type { DeliverySetting } from "@/types/models";
import { restApi } from "@/lib/rest-client";
import { API_BASE_URL } from "@/lib/api-config";
import { useNotice } from "@/components/common/NoticeDialog";

type OverrideRow = { area: string; fee: string };

export default function ShippingPage() {
	const { notify } = useNotice();

	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState("");

	const [defaultFee, setDefaultFee] = useState("3");
	const [overrides, setOverrides] = useState<OverrideRow[]>([]);
	const [areaOptions, setAreaOptions] = useState<string[]>([]);

	// Load the delivery settings singleton.
	const loadConfig = useCallback(async () => {
		setLoading(true);
		setError("");
		try {
			const cfg = await restApi.shipping.getDeliveryConfig();
			setDefaultFee(String(cfg.defaultFee ?? 3));
			setOverrides(
				(cfg.areaOverrides ?? []).map((o) => ({
					area: o.area,
					fee: String(o.fee),
				})),
			);
		} catch (err) {
			console.error("Failed to load delivery settings", err);
			setError("Failed to load delivery settings.");
		} finally {
			setLoading(false);
		}
	}, []);

	// Load the full Kuwait area list (same source the storefront uses), so the
	// override area always matches the value saved on an order.
	const loadAreas = useCallback(async () => {
		try {
			const res = await fetch(`${API_BASE_URL}/enums/kuwaitGovernorateCities`);
			const json = await res.json();
			const raw = json.data ?? json;
			const all = new Set<string>();
			for (const val of Object.values(raw as Record<string, any>)) {
				const cities =
					(val as any).cityValues ??
					(val as any).cities?.map((c: any) => c.value ?? c) ??
					[];
				for (const c of cities) all.add(String(c));
			}
			setAreaOptions(Array.from(all).sort());
		} catch (err) {
			console.error("Failed to load Kuwait areas", err);
		}
	}, []);

	useEffect(() => {
		void loadConfig();
		void loadAreas();
	}, [loadConfig, loadAreas]);

	const addOverride = () =>
		setOverrides((prev) => [...prev, { area: "", fee: "" }]);

	const removeOverride = (idx: number) =>
		setOverrides((prev) => prev.filter((_, i) => i !== idx));

	const updateOverride = (idx: number, patch: Partial<OverrideRow>) =>
		setOverrides((prev) =>
			prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)),
		);

	// Areas already chosen (so the dropdown doesn't offer the same area twice).
	const usedAreas = useMemo(
		() => new Set(overrides.map((o) => o.area).filter(Boolean)),
		[overrides],
	);

	const handleSave = async () => {
		setError("");

		const fee = Number(defaultFee);
		if (!Number.isFinite(fee) || fee < 0) {
			setError("Default fee must be a non-negative number.");
			return;
		}

		const cleaned: { area: string; fee: number }[] = [];
		for (const row of overrides) {
			const area = row.area.trim();
			const f = Number(row.fee);
			if (!area) {
				setError("Every area override needs an area selected.");
				return;
			}
			if (!Number.isFinite(f) || f < 0) {
				setError(`Fee for "${area}" must be a non-negative number.`);
				return;
			}
			cleaned.push({ area, fee: f });
		}

		setSaving(true);
		try {
			const cfg: DeliverySetting = await restApi.shipping.updateDeliveryConfig({
				defaultFee: fee,
				areaOverrides: cleaned,
			});
			setDefaultFee(String(cfg.defaultFee));
			setOverrides(
				(cfg.areaOverrides ?? []).map((o) => ({
					area: o.area,
					fee: String(o.fee),
				})),
			);
			notify({
				title: "Saved",
				message: "Delivery fees updated.",
			});
		} catch (err) {
			console.error("Failed to save delivery settings", err);
			setError("Failed to save delivery settings.");
		} finally {
			setSaving(false);
		}
	};

	return (
		<AdminLayout>
			<PageHeader
				title="Delivery Fee"
				description="One Standard delivery — a default fee for all areas, with per-area exceptions"
				onRefresh={() => void loadConfig()}
				refreshing={loading}
			/>

			<div className="p-6 max-w-2xl space-y-6">
				{error && (
					<div className="text-sm text-destructive border border-destructive/30 bg-destructive/5 rounded-lg p-3">
						{error}
					</div>
				)}

				{/* Default fee */}
				<Card>
					<CardHeader>
						<div className="flex items-center gap-2">
							<div className="p-2 rounded-lg bg-primary/10">
								<Truck className="h-4 w-4 text-primary" />
							</div>
							<div>
								<CardTitle>Standard Delivery</CardTitle>
								<CardDescription>
									The fee charged for any area without an exception below.
								</CardDescription>
							</div>
						</div>
					</CardHeader>
					<CardContent>
						<div className="space-y-2 max-w-xs">
							<Label htmlFor="defaultFee">Default fee (KWD)</Label>
							<Input
								id="defaultFee"
								type="number"
								step="0.001"
								min="0"
								value={defaultFee}
								onChange={(e) => setDefaultFee(e.target.value)}
								disabled={loading}
							/>
						</div>
					</CardContent>
				</Card>

				{/* Area overrides */}
				<Card>
					<CardHeader>
						<CardTitle>Area exceptions</CardTitle>
						<CardDescription>
							Areas that cost more than the default (e.g. Umm Al Haiman, Sabah
							Al-Ahmad Sea City). Everything else uses the default fee.
						</CardDescription>
					</CardHeader>
					<CardContent className="space-y-3">
						{overrides.length === 0 && (
							<p className="text-sm text-muted-foreground">
								No exceptions — every area uses the default fee.
							</p>
						)}

						{overrides.map((row, idx) => (
							<div key={idx} className="flex items-end gap-2">
								<div className="flex-1 space-y-1">
									{idx === 0 && (
										<Label className="text-xs text-muted-foreground">Area</Label>
									)}
									<Select
										value={row.area || undefined}
										onValueChange={(v) => updateOverride(idx, { area: v })}>
										<SelectTrigger>
											<SelectValue placeholder="Select area" />
										</SelectTrigger>
										<SelectContent>
											{/* Keep the current value selectable even if it's not in the list */}
											{row.area && !areaOptions.includes(row.area) && (
												<SelectItem value={row.area}>{row.area}</SelectItem>
											)}
											{areaOptions
												.filter((a) => a === row.area || !usedAreas.has(a))
												.map((a) => (
													<SelectItem key={a} value={a}>
														{a}
													</SelectItem>
												))}
										</SelectContent>
									</Select>
								</div>
								<div className="w-32 space-y-1">
									{idx === 0 && (
										<Label className="text-xs text-muted-foreground">
											Fee (KWD)
										</Label>
									)}
									<Input
										type="number"
										step="0.001"
										min="0"
										value={row.fee}
										placeholder="0.000"
										onChange={(e) => updateOverride(idx, { fee: e.target.value })}
									/>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									className="text-destructive"
									onClick={() => removeOverride(idx)}
									aria-label="Remove area">
									<Trash2 className="h-4 w-4" />
								</Button>
							</div>
						))}

						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={addOverride}
							disabled={loading}>
							<Plus className="h-4 w-4 mr-1" />
							Add area exception
						</Button>
					</CardContent>
				</Card>

				<div className="flex justify-end">
					<Button onClick={() => void handleSave()} disabled={loading || saving}>
						{saving ? "Saving…" : "Save changes"}
					</Button>
				</div>
			</div>
		</AdminLayout>
	);
}
