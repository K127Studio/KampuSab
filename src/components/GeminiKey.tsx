"use client";

import { useState } from "react";
import {
  Badge, Box, Button, Card, CardContent, Form, FormCard, FormErrorDialog, FormSectionHeading, Input, List,
  Paragraph, RadioGroup, SavingOverlay, Spacer,
} from "@dem-ui/core";
import { ExternalLink, KeyRound, Unplug } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { chooseModel, connectKey, disconnectKey } from "@/server/actions";
import type { ConnectionView } from "@/server/connection";

/** Offers to use the visitor's own key, which has no daily limit. */
export function ConnectKey() {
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
    <Box>
      <FormCard>
        <FormSectionHeading icon={KeyRound} title={t.key.title} subtitle={t.key.subtitle} />
        <List isOrdered items={t.key.steps} />
        <Spacer height="sm" />
        <Button variant="outline" icon={<ExternalLink />} href="https://aistudio.google.com/apikey" isExternalLink>
          {t.key.open}
        </Button>
        <Spacer height="sm" />
        <Form onSubmit={(e) => { e.preventDefault(); void connect(); }}>
          <Box className="flex flex-col gap-3 md:flex-row md:items-end">
            <Box className="min-w-0 flex-1">
              <Input label={t.key.label} type="password" autoComplete="off" value={key} onChange={setKey} required />
            </Box>
            <Button type="submit" variant="success" disabled={!key.trim()}>{t.key.connect}</Button>
          </Box>
        </Form>
        <Paragraph size="sm" isMuted className="mt-4">{t.key.privacy}</Paragraph>
      </FormCard>
      <SavingOverlay isVisible={isChecking} label={t.key.checking} />
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </Box>
  );
}

const AUTOMATIC = "automatic";

/** The connected key, and which of its models to use first. */
export function ConnectedKey({ connection }: { connection: ConnectionView }) {
  const { t } = useI18n();
  const [error, setError] = useState<string>();
  const [model, setModel] = useState<string>(connection.preferred ?? AUTOMATIC);

  async function choose(value: string) {
    setModel(value);
    const result = await chooseModel(value === AUTOMATIC ? undefined : value);
    if (!result.ok) setError(result.error);
  }

  return (
    <Card variant="outline">
      <CardContent className="flex flex-col gap-4">
        <Box className="flex flex-wrap items-center justify-between gap-3">
          <Box className="flex flex-wrap items-center gap-2">
            <Badge variant="success">{t.key.connected}</Badge>
            <Paragraph size="sm" isMuted>{t.key.ending(connection.keyEnd)}</Paragraph>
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
      </CardContent>
      <FormErrorDialog error={errorText(t, error)} onClose={() => setError(undefined)} title={t.errors.title} closeLabel={t.errors.ok} />
    </Card>
  );
}
