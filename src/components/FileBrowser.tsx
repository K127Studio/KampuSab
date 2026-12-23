"use client";

import { useState } from "react";
import {
  Badge, Box, Button, Code, Divider, FormNote, List, ListItem, Modal, ModalBody, ModalHeader,
  Paragraph, Text, formatBytes,
} from "@dem-ui/core";
import { CornerLeftUp, Film, Folder, FolderSearch, HardDrive } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { errorText } from "@/i18n/messages";
import { browse, type FolderView } from "@/server/actions";

/** The browser cannot give the path of a picked file, so the server lists the folders. */
export function FileBrowser({ onPick, disabled }: { onPick: (file: string) => void; disabled?: boolean }) {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<FolderView>();
  const [error, setError] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);

  async function go(dir?: string) {
    setIsLoading(true);
    const result = await browse(dir);
    setIsLoading(false);
    if (result.ok) setView(result.data);
    setError(result.ok ? undefined : result.error);
  }
  const join = (name: string) => {
    const { dir } = view!;
    if (/[\\/]$/.test(dir)) return dir + name;
    return dir + (dir.includes("\\") ? "\\" : "/") + name;
  };
  const row = "w-full justify-start";

  return (
    <>
      <Button size="lg" variant="primary" icon={<FolderSearch />} disabled={disabled}
        onClick={() => { setIsOpen(true); if (!view) void go(); }}>
        {t.create.browse}
      </Button>
      <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} size="2xl">
        <ModalHeader>{t.browser.title}</ModalHeader>
        <ModalBody>
          {error && <FormNote tone="danger">{errorText(t, error)}</FormNote>}
          {view && (
            <>
              <Box className="flex flex-wrap items-center gap-2">
                {view.drives.map((drive) => (
                  <Button key={drive} size="sm" variant="outline" icon={<HardDrive />} onClick={() => go(drive)}>
                    {drive}
                  </Button>
                ))}
                {view.parent && (
                  <Button size="sm" variant="accent" icon={<CornerLeftUp />} onClick={() => go(view.parent)}>
                    {t.browser.up}
                  </Button>
                )}
              </Box>
              <Paragraph className="mt-3 break-all"><Code>{view.dir}</Code></Paragraph>
              <Divider spacing="sm" />
              <List marker="none" spacing="sm" aria-busy={isLoading} className="max-h-[50vh] overflow-y-auto p-1">
                {view.videos.map(({ name, size }) => (
                  <ListItem key={name}>
                    <Button variant="primary" className={row} icon={<Film />}
                      onClick={() => { onPick(join(name)); setIsOpen(false); }}>
                      <Text isTruncated className="flex-1 text-left">{name}</Text>
                      <Badge size="sm">{formatBytes(size)}</Badge>
                    </Button>
                  </ListItem>
                ))}
                {view.folders.map((name) => (
                  <ListItem key={name}>
                    <Button variant="ghost" className={row} icon={<Folder />} onClick={() => go(join(name))}>
                      <Text isTruncated>{name}</Text>
                    </Button>
                  </ListItem>
                ))}
              </List>
              {!view.videos.length && <Paragraph isMuted size="sm">{t.browser.empty}</Paragraph>}
            </>
          )}
        </ModalBody>
      </Modal>
    </>
  );
}
