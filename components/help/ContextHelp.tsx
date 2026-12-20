/**
 * Accessible contextual help trigger for headings and dialogs.
 * Uses the same catalog as the help center.
 */
"use client";

import { useAuth } from "@/components/auth/AuthContext";
import HelpIconButton from "@/components/HelpIconButton";
import type { ContextHelpKey } from "@/lib/contextHelp";
import { getHelpEntry } from "@/lib/helpCatalog";

export default function ContextHelp({ topic }: { topic: ContextHelpKey }) {
  const { isLoggedIn } = useAuth();
  const entry = getHelpEntry(topic);
  if (!entry) return null;
  const title = `Nápověda – ${entry.title}`;
  return (
    <HelpIconButton
      helpKey={topic}
      helpText={entry.intro}
      breadcrumbs={isLoggedIn ? undefined : []}
      title={title}
      modalTitle={title}
      className="shrink-0 self-center"
    />
  );
}
