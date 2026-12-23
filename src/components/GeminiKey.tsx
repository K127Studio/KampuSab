"use client";

import { useState } from "react";
import {
  Badge, Box, Button, Form, FormErrorDialog, Heading, Input, List, Paragraph, RadioGroup, SavingOverlay,
} from "@dem-ui/core";
import { Clapperboard, ExternalLink, Infinity as Unlimited, KeyRound, Unplug } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { chooseModel, connectKey, disconnectKey } from "@/server/actions";
import type { ConnectionView } from "@/server/connection";
import { PANEL, StepCard } from "./StepCard";

/** Today's videos with the site's key. Without `total` there is no limit. */
export interface FreeVideos {
  left?: number;
  total?: number;
}

/** The first step: the site's free videos, or the visitor's own key. `free` is missing without a site's key. */
export function ChooseAccess({ connection, free }: { connection?: ConnectionView; free?: FreeVideos }) {
  const { t } = useI18n();
  return (
    <StepCard number={t.create.numbers[0]} tint="sun" title={t.key.step} subtitle={connection ? undefined : free ? t.key.stepHint : t.key.needed}>
      {connection ? <ConnectedKey connection={connection} /> : <NotConnected free={free} />}
    </StepCard>
  );
}

function NotConnected({ free }: { free?: FreeVideos }) {
  const { t } = useI18n();
  const mustConnect = !free || free.left === 0;
  const [isOpen, setIsOpen] = useState(mustConnect);
  if (!free) return <ConnectForm />;
  return (
    <>
      <Box className="grid gap-4 lg:grid-cols-2">
        <FreePanel {...free} />
        <Box className={`${PANEL} flex flex-col items-start gap-3`}>
          <Heading level={3} size="md">{t.key.title}</Heading>
          <Box className="flex items-center gap-3">
            <Unlimited aria-hidden className="size-10 shrink-0" />
            <Paragraph className="font-bold">{t.key.unlimited}</Paragraph>
          </Box>
          <Paragraph size="sm" isMuted>{t.key.subtitle}</Paragraph>
          <Button className="mt-auto" variant={mustConnect ? "success" : "outline"} icon={<KeyRound />}
            aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
            {isOpen ? t.key.hide : t.key.use}
          </Button>
        </Box>
      </Box>
      {isOpen && <ConnectForm />}
    </>
  );
}

/** More tickets than this would only be noise: the number is enough. */
const MAX_TICKETS = 10;

function FreePanel({ left, total }: FreeVideos) {
  const { t } = useI18n();
  const isLimited = left !== undefined && total !== undefined;
  return (
    <Box className={`${PANEL} flex flex-col items-start gap-3`}>
      <Box className="flex w-full flex-wrap items-center justify-between gap-2">
        <Heading level={3} size="md">{t.key.free}</Heading>
        <Badge variant={left === 0 ? "warning" : "success"}>{left === 0 ? t.key.usedUp : t.key.inUse}</Badge>
      </Box>
      {isLimited ? (
        <>
          <Paragraph className="flex flex-wrap items-baseline gap-x-3">
            <Box as="span" className="font-display text-5xl font-bold">{left}</Box>
            <Box as="span" className="font-bold">{t.key.left(total)}</Box>
          </Paragraph>
          {total <= MAX_TICKETS && (
            <Box aria-hidden className="grid w-full max-w-xs grid-cols-5 gap-2">
              {Array.from({ length: total }, (_, i) => (
                <Box key={i} className={`grid h-10 place-items-center rounded-lg border-2 border-black ${i < left ? "bg-success text-on-success" : "border-dashed opacity-35"}`}>
                  <Clapperboard className="size-5" />
                </Box>
              ))}
            </Box>
          )}
          <Paragraph size="sm" isMuted>{left === 0 ? t.key.comeBack : t.key.renews}</Paragraph>
        </>
      ) : <Paragraph>{t.key.noLimit}</Paragraph>}
    </Box>
  );
}

function ConnectForm() {
  const { t } = useI18n();
  const [key, setKey] = useState("");
  const [isChecking, setIsChecking] = useState(false);
  const [error, setError] = useState<string>();

  async function connect() {
    setIsChecking(true);
    const result = await connectKey(key);
    setIsChecking(false);
    if (result.ok) setKey("");
    else setError(result.error);
  }

  return (
    <Box className={`${PANEL} flex flex-col gap-5`}>
      <List isOrdered items={t.key.steps} />
      <Box>
        <Button variant="outline" icon={<ExternalLink />} href="https://aistudio.google.com/apikey" isExternalLink>
          {t.key.open}
        </Button>
      </Box>
      <Form onSubmit={(e) => { e.preventDefault(); void connect(); }}>
        <Box className="flex flex-col gap-3 md:flex-row md:items-end">
          <Box className="min-w-0 flex-1">
            <Input label={t.key.label} type="password" autoComplete="off" value={key} onChange={setKey} required />
          </Box>
          <Button type="submit" variant="success" disabled={!key.trim()}>{t.key.connect}</Button>
        </Box>
      </Form>
      <Paragraph size="sm" isMuted>{t.key.privacy}</Paragraph>
      <SavingOverlay isVisible={isChecking} label={t.key.checking} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </Box>
  );
}

const AUTOMATIC = "automatic";

/** The connected key, and which of its models to use first. */
function ConnectedKey({ connection }: { connection: ConnectionView }) {
  const { t } = useI18n();
  const [error, setError] = useState<string>();
  const [model, setModel] = useState<string>(connection.preferred ?? AUTOMATIC);

  async function choose(value: string) {
    setModel(value);
    const result = await chooseModel(value === AUTOMATIC ? undefined : value);
    if (!result.ok) setError(result.error);
  }

  return (
    <Box className={`${PANEL} flex flex-col gap-5`}>
      <Box className="flex flex-wrap items-center justify-between gap-3">
        <Box className="flex items-center gap-3">
          <Unlimited aria-hidden className="size-10 shrink-0" />
          <Box>
            <Box className="flex flex-wrap items-center gap-2">
              <Paragraph className="font-bold">{t.key.unlimited}</Paragraph>
              <Badge variant="success">{t.key.connected}</Badge>
            </Box>
            <Paragraph size="sm" isMuted>{t.key.ending(connection.keyEnd)}</Paragraph>
          </Box>
        </Box>
        <Button size="sm" variant="outline" icon={<Unplug />} onClick={() => void disconnectKey()}>{t.key.disconnect}</Button>
      </Box>
      <RadioGroup
        name="model"
        value={model}
        onChange={(value) => void choose(value)}
        options={[
          { value: AUTOMATIC, label: t.key.automatic, description: t.key.automaticHint },
          ...connection.models.map((id) => ({ value: id, label: id })),
        ]}
      />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </Box>
  );
}
