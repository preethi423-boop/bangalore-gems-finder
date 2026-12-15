import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { UserRound, ShieldCheck, KeyRound, CreditCard, LogIn, PlayCircle, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { ApiKeyDialog } from "@/components/ApiKeyDialog";
import { UserNotificationsBell } from "@/components/UserNotificationsBell";

export function AccountMenu({ signedIn, isAdmin, hasKey }: { signedIn: boolean; isAdmin: boolean; hasKey: boolean }) {
  const [keyOpen, setKeyOpen] = useState(false);
  return (
    <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
      <UserNotificationsBell signedIn={signedIn} />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" size="icon" className="shrink-0 rounded-full" aria-label="Account and settings" title="Account and settings">
            <UserRound className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link to={signedIn ? "/account" : "/auth"} search={signedIn ? undefined : { returnTo: "/" }}>
              {signedIn ? <UserRound className="size-4" /> : <LogIn className="size-4" />}
              {signedIn ? "My account" : "Sign in"}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/subscription">
              <CreditCard className="size-4" />
              Plans &amp; subscription
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/seasonal-tours">
              <Sparkles className="size-4 text-primary" />
              Seasonal tours
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/demo-videos">
              <PlayCircle className="size-4" />
              Demo video
            </Link>
          </DropdownMenuItem>
          {signedIn && isAdmin ? (
            <DropdownMenuItem asChild>
              <Link to="/admin">
                <ShieldCheck className="size-4" />
                Admin dashboard
              </Link>
            </DropdownMenuItem>
          ) : null}
          {signedIn && isAdmin ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setKeyOpen(true)}>
                <KeyRound className="size-4" />
                Google API key
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {signedIn && isAdmin ? (
        <ApiKeyDialog hasKey={hasKey} controlledOpen={keyOpen} onControlledOpenChange={setKeyOpen} />
      ) : null}
    </div>
  );
}
