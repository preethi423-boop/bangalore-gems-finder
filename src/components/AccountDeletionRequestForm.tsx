import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, CheckCircle2, Clock, Loader2, Trash2, XCircle } from "lucide-react";
import {
  ACCOUNT_DELETION_REASONS,
  cancelMyDeletionRequest,
  getMyDeletionRequest,
  submitAccountDeletionRequest,
} from "@/lib/account-deletion.functions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";

function formatDateTime(iso: string | null) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AccountDeletionRequestForm({ userEmail }: { userEmail?: string | null }) {
  const fetchMyRequest = useServerFn(getMyDeletionRequest);
  const submitRequestFn = useServerFn(submitAccountDeletionRequest);
  const cancelRequestFn = useServerFn(cancelMyDeletionRequest);
  const queryClient = useQueryClient();

  const [reason, setReason] = useState<string>(ACCOUNT_DELETION_REASONS[0]);
  const [details, setDetails] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const requestQuery = useQuery({
    queryKey: ["my-account-deletion-request"],
    queryFn: () => fetchMyRequest(),
  });

  const submitMutation = useMutation({
    mutationFn: async () =>
      submitRequestFn({
        data: {
          reason,
          details: details.trim(),
          confirmDelete: true,
        },
      }),
    onSuccess: async () => {
      setFormError(null);
      setDetails("");
      setConfirmDelete(false);
      setSuccessMessage(
        "Your account deletion request has been submitted. Our admin team will review and process it shortly.",
      );
      await queryClient.invalidateQueries({ queryKey: ["my-account-deletion-request"] });
    },
    onError: (err) => {
      setSuccessMessage(null);
      setFormError(err instanceof Error ? err.message : "Could not submit your deletion request.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async (requestId: string) => cancelRequestFn({ data: { requestId } }),
    onSuccess: async () => {
      setFormError(null);
      setSuccessMessage("Your pending account deletion request has been cancelled.");
      await queryClient.invalidateQueries({ queryKey: ["my-account-deletion-request"] });
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Could not cancel your deletion request.");
    },
  });

  const latest = requestQuery.data ?? null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    if (!reason.trim()) {
      setFormError("Please choose a reason for deleting your account.");
      return;
    }
    if (details.trim().length < 5) {
      setFormError("Please enter at least 5 characters explaining why you want to delete your account.");
      return;
    }
    if (!confirmDelete) {
      setFormError("Please tick the confirmation checkbox before submitting.");
      return;
    }

    submitMutation.mutate();
  };

  if (requestQuery.isPending) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Checking account deletion status…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {successMessage ? (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-700" />
          <span>{successMessage}</span>
        </div>
      ) : null}

      {formError ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>{formError}</span>
        </div>
      ) : null}

      {latest?.status === "pending" ? (
        <div className="space-y-3 rounded-xl border border-amber-300/70 bg-amber-50/70 p-4 text-sm">
          <div className="flex items-center gap-2 font-medium text-amber-900">
            <Clock className="size-4 shrink-0" />
            Account deletion request pending review
          </div>
          <p className="text-xs text-amber-900/90">
            Submitted on {formatDateTime(latest.created_at)}. An administrator will review your
            request and permanently delete your account.
          </p>
          <div className="space-y-1 rounded-lg bg-background/80 p-3 text-xs">
            <p>
              <span className="font-medium text-foreground">Reason:</span>{" "}
              <span className="text-muted-foreground">{latest.reason}</span>
            </p>
            <p>
              <span className="font-medium text-foreground">Details:</span>{" "}
              <span className="whitespace-pre-wrap text-muted-foreground">{latest.details}</span>
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={cancelMutation.isPending}
            onClick={() => cancelMutation.mutate(latest.id)}
          >
            {cancelMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <XCircle className="size-4" />
            )}
            Cancel deletion request
          </Button>
        </div>
      ) : (
        <>
          {latest?.status === "rejected" ? (
            <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
                Previous request rejected ({formatDateTime(latest.processed_at)})
              </p>
              {latest.admin_notes ? <p className="mt-1">Admin note: {latest.admin_notes}</p> : null}
              <p className="mt-1">You can submit a new request below if you still wish to delete your account.</p>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {userEmail ? (
              <p className="text-xs text-muted-foreground">
                Signed in as <span className="font-medium text-foreground">{userEmail}</span>
              </p>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="deletion-reason">Reason for deleting your account</Label>
              <select
                id="deletion-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                {ACCOUNT_DELETION_REASONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="deletion-details">Why do you want to delete your account?</Label>
              <Textarea
                id="deletion-details"
                required
                rows={4}
                maxLength={1500}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Please share the details or reason for your account deletion request..."
              />
              <p className="text-[11px] text-muted-foreground">
                {details.trim().length}/1500 characters · Your feedback helps us improve Namma Spot.
              </p>
            </div>

            <div className="rounded-lg border border-destructive/25 bg-destructive/5 p-3 text-xs text-muted-foreground space-y-1">
              <p className="font-medium text-foreground">What happens when your account is deleted</p>
              <p>
                Once an administrator approves and processes your request, your Namma Spot profile,
                sign-in credentials, free trial or subscription access records, and device links
                will be permanently deleted and cannot be recovered.
              </p>
            </div>

            <div className="flex items-start gap-2.5">
              <Checkbox
                id="confirm-account-deletion"
                checked={confirmDelete}
                onCheckedChange={(checked) => setConfirmDelete(checked === true)}
                className="mt-0.5"
              />
              <Label
                htmlFor="confirm-account-deletion"
                className="cursor-pointer text-xs font-normal leading-relaxed text-muted-foreground"
              >
                I understand that once an administrator deletes my account, all associated account
                access will be permanently removed and cannot be undone.
              </Label>
            </div>

            <Button
              type="submit"
              variant="destructive"
              size="sm"
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Submit account deletion request
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
