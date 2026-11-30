import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Loader2, Plus, Trash2 } from "lucide-react";
import {
  createPromoCode,
  deletePromoCode,
  listPromoCodes,
  togglePromoCode,
  type PromoCodeRow,
} from "@/lib/admin-subscriptions.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function AdminPromoCodesPanel() {
  const fetchPromos = useServerFn(listPromoCodes);
  const createFn = useServerFn(createPromoCode);
  const toggleFn = useServerFn(togglePromoCode);
  const deleteFn = useServerFn(deletePromoCode);
  const queryClient = useQueryClient();

  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<"percent" | "flat">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [applicableTier, setApplicableTier] = useState<"both" | "monthly" | "yearly">("both");
  const [validUntil, setValidUntil] = useState("");
  const [maxUses, setMaxUses] = useState("");
  const [description, setDescription] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const promos = useQuery({
    queryKey: ["admin-promo-codes"],
    queryFn: () => fetchPromos(),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["admin-promo-codes"] });

  const createMutation = useMutation({
    mutationFn: async () => {
      const value = Number(discountValue);
      if (!Number.isFinite(value) || value <= 0) throw new Error("Enter a positive discount value.");
      const parsedExpiry = validUntil ? new Date(validUntil).toISOString() : null;
      const parsedMax = maxUses.trim() ? Number(maxUses) : null;
      return createFn({
        data: {
          code: code.trim().toUpperCase(),
          discountType,
          discountValue: value,
          applicableTier,
          validUntil: parsedExpiry,
          maxUses: parsedMax,
          description: description.trim() || null,
        },
      });
    },
    onSuccess: async () => {
      setCode("");
      setDiscountValue("");
      setValidUntil("");
      setMaxUses("");
      setDescription("");
      await invalidate();
    },
  });

  const toggleMutation = useMutation({
    mutationFn: (p: PromoCodeRow) => toggleFn({ data: { id: p.id, active: !p.active } }),
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: invalidate,
  });

  const generateCode = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let next = "NAMMA";
    for (let i = 0; i < 4; i++) next += chars[Math.floor(Math.random() * chars.length)];
    setCode(next);
  };

  const copyCode = async (p: PromoCodeRow) => {
    try {
      await navigator.clipboard.writeText(p.code);
      setCopiedId(p.id);
      setTimeout(() => setCopiedId((prev) => (prev === p.id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures in restricted browsers.
    }
  };

  return (
    <section className="mt-6 grid gap-6 border-t border-border pt-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
      <form
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
        onSubmit={(e) => {
          e.preventDefault();
          createMutation.mutate();
        }}
      >
        <div>
          <h2 className="text-base font-semibold">Create promo code</h2>
          <p className="text-xs text-muted-foreground">
            Users can apply active promo codes while subscribing to monthly or yearly plans.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="promo-code">Promo code</Label>
          <div className="flex gap-2">
            <Input
              id="promo-code"
              required
              maxLength={32}
              placeholder="e.g. NAMMA20"
              className="font-mono uppercase"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
            <Button type="button" variant="outline" size="sm" onClick={generateCode}>
              Generate
            </Button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="promo-discount-type">Discount type</Label>
            <Select value={discountType} onValueChange={(v) => setDiscountType(v as "percent" | "flat")}>
              <SelectTrigger id="promo-discount-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="percent">Percentage (%)</SelectItem>
                <SelectItem value="flat">Flat amount (₹)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="promo-discount-val">
              Discount value ({discountType === "percent" ? "%" : "₹"})
            </Label>
            <Input
              id="promo-discount-val"
              type="number"
              min="1"
              max={discountType === "percent" ? "99" : undefined}
              step="0.01"
              required
              placeholder={discountType === "percent" ? "20" : "100"}
              value={discountValue}
              onChange={(e) => setDiscountValue(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="promo-tier">Applicable plan</Label>
          <Select value={applicableTier} onValueChange={(v) => setApplicableTier(v as "both" | "monthly" | "yearly")}>
            <SelectTrigger id="promo-tier">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="both">Both (Monthly &amp; Yearly)</SelectItem>
              <SelectItem value="monthly">Monthly only</SelectItem>
              <SelectItem value="yearly">Yearly only</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="promo-valid-until">Valid until (optional)</Label>
            <Input
              id="promo-valid-until"
              type="datetime-local"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="promo-max-uses">Max uses (optional)</Label>
            <Input
              id="promo-max-uses"
              type="number"
              min="1"
              placeholder="Unlimited"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="promo-desc">Description (optional)</Label>
          <Input
            id="promo-desc"
            maxLength={120}
            placeholder="e.g. Launch discount for Bengaluru explorers"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        {createMutation.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {createMutation.error.message}
          </p>
        ) : null}

        <Button type="submit" className="w-full" disabled={createMutation.isPending}>
          {createMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          Create promo code
        </Button>
      </form>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Active &amp; past promo codes</h2>
          <Badge variant="secondary">{promos.data?.length ?? 0} total</Badge>
        </div>

        {promos.isLoading ? (
          <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading promo codes...
          </div>
        ) : promos.isError ? (
          <p role="alert" className="text-sm text-destructive">
            Could not load promo codes: {promos.error.message}
          </p>
        ) : !promos.data?.length ? (
          <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No promo codes yet. Create your first monthly or yearly discount code on the left.
          </p>
        ) : (
          <div className="space-y-2.5">
            {promos.data.map((p) => {
              const expired = Boolean(p.valid_until && Date.parse(p.valid_until) <= Date.now());
              const exhausted = p.max_uses != null && p.used_count >= p.max_uses;
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-border bg-card p-4"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-sm font-semibold">
                        {p.code}
                      </span>
                      <Badge variant="default">
                        {p.discount_type === "percent" ? `${p.discount_value}% OFF` : `₹${p.discount_value} OFF`}
                      </Badge>
                      <Badge variant="secondary">
                        {p.applicable_tier === "both"
                          ? "Monthly & Yearly"
                          : p.applicable_tier === "yearly"
                            ? "Yearly only"
                            : "Monthly only"}
                      </Badge>
                      {!p.active ? (
                        <Badge variant="outline">Paused</Badge>
                      ) : expired ? (
                        <Badge variant="destructive">Expired</Badge>
                      ) : exhausted ? (
                        <Badge variant="outline">Limit reached</Badge>
                      ) : null}
                    </div>
                    {p.description ? <p className="text-xs text-muted-foreground">{p.description}</p> : null}
                    <p className="text-xs text-muted-foreground">
                      Uses: {p.used_count}
                      {p.max_uses != null ? ` / ${p.max_uses}` : " (unlimited)"}
                      {p.valid_until ? ` · Expires ${new Date(p.valid_until).toLocaleString("en-IN")}` : " · No expiry"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Copy ${p.code}`}
                      onClick={() => copyCode(p)}
                    >
                      {copiedId === p.id ? <Check className="size-4 text-primary" /> : <Copy className="size-4" />}
                    </Button>
                    <Switch
                      checked={p.active}
                      onCheckedChange={() => toggleMutation.mutate(p)}
                      aria-label={`${p.active ? "Pause" : "Activate"} ${p.code}`}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Delete ${p.code}`}
                      onClick={() => deleteMutation.mutate(p.id)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
