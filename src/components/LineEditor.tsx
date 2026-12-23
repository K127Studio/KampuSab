"use client";

import { useState } from "react";
import {
  Blockquote, Box, Button, Form, FormNote, Kbd, Meter, Modal, ModalBody, ModalFooter,
  ModalHeader, Paragraph, Textarea,
} from "@dem-ui/core";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { findProblem } from "@/core/translator";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import type { ProjectLine } from "@/lib/project";
import { FAST, readingSpeed } from "./Review";

interface LineEditorProps {
  line: ProjectLine;
  total: number;
  /** Resolves to an error message when saving fails. */
  onSave: (text: string) => Promise<string | undefined>;
  onMove: (id: number) => void;
  onClose: () => void;
}

/** The dialog focuses itself just after it appears, so the field asks a moment later. */
function focusOnOpen(field: HTMLInputElement | HTMLTextAreaElement | null) {
  const timer = setTimeout(() => field?.focus(), 50);
  return () => clearTimeout(timer);
}

export function LineEditor({ line, total, onSave, onMove, onClose }: LineEditorProps) {
  const { t } = useI18n();
  const [text, setText] = useState(line.translated ?? "");
  const [error, setError] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const problem = findProblem(line.text, text);
  const speed = readingSpeed(line, text);
  const isLast = line.id === total - 1;

  async function save() {
    if (problem || isSaving) return;
    setIsSaving(true);
    const failure = await onSave(text);
    setIsSaving(false);
    if (failure) setError(failure);
    else if (isLast) onClose();
    else onMove(line.id + 1);
  }

  return (
    <Modal isOpen onClose={onClose} size="2xl">
      <ModalHeader>{t.editor.title(line.id + 1, total)}</ModalHeader>
      <Form onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <ModalBody className="flex flex-col gap-5">
          <Blockquote footer={`${line.speaker ? `${line.speaker} · ` : ""}${line.start} – ${line.end}`}>
            {line.text}
          </Blockquote>
          <Textarea
            label={t.languages.khm} lang="km" rows={3} ref={focusOnOpen} value={text} onChange={setText}
            error={errorText(t, problem)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void save(); } }}
          />
          <Meter label={t.editor.speed(speed)} value={Math.min(speed, 40)}
            min={0} max={40} low={FAST} high={30} optimum={10} />
          {/⟦\d+⟧/.test(line.text) && (
            <Paragraph size="sm" isMuted>{t.editor.marks}</Paragraph>
          )}
          {error && <FormNote tone="danger">{errorText(t, error)}</FormNote>}
          <Paragraph size="sm" isMuted><Kbd className="mr-1">Ctrl</Kbd> + <Kbd className="mx-1">{t.editor.enter}</Kbd> {t.editor.shortcut}</Paragraph>
        </ModalBody>
        <ModalFooter>
          <Box className="flex w-full flex-wrap justify-between gap-3">
            <Box className="flex gap-3">
              <Button variant="outline" icon={<ArrowLeft />} aria-label={t.editor.previous}
                disabled={line.id === 0} onClick={() => onMove(line.id - 1)} />
              <Button variant="outline" icon={<ArrowRight />} aria-label={t.editor.next}
                disabled={isLast} onClick={() => onMove(line.id + 1)} />
            </Box>
            <Button type="submit" variant="success" icon={<Check />} isLoading={isSaving} disabled={!!problem}>
              {t.editor.approve}
            </Button>
          </Box>
        </ModalFooter>
      </Form>
    </Modal>
  );
}
