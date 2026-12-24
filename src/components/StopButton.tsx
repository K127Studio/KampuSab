"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, FormErrorDialog } from "@dem-ui/core";
import { Square } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { stopProject } from "@/server/actions";

/** No question first: nothing is lost, and the translation can be resumed. */
export function StopButton({ id, className }: { id: string; className?: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [isStopping, setIsStopping] = useState(false);
  const [error, setError] = useState<string>();

  async function stop() {
    setIsStopping(true);
    const result = await stopProject(id);
    setIsStopping(false);
    if (!result.ok) return setError(result.error);
    router.refresh();
  }

  return (
    <>
      <Button className={className} variant="danger" icon={<Square fill="currentColor" />} disabled={isStopping} onClick={stop}>
        {isStopping ? t.review.stopping : t.review.stop}
      </Button>
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)}
        title={t.errors.title} closeLabel={t.errors.ok} />
    </>
  );
}
