/**
 * Open EditImageModal for an owned profile photo.
 * Reuse the image API and reload the history after a successful update.
 */
"use client";
import { useEffect, useState } from "react";
import EditImageModal, { type EditImageInitial } from "./EditImageModal";
import {
  getMyImageForEdit,
  updateMyImageFile,
  updateMyImageMetadata,
} from "@/lib/api/images";

export default function ProfilePhotoEditor({ imageId }: { imageId: number }) {
  const [initial, setInitial] = useState<EditImageInitial | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const close = () => location.replace("/profile/photos/" + imageId);
  useEffect(() => {
    let active = true;
    getMyImageForEdit(imageId)
      .then((data) => {
        if (!active) return;
        if (Number(data?.id) !== imageId) throw Error("Fotka není dostupná.");
        setInitial({ ...data, id: imageId });
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : "Fotku se nepodařilo načíst.",
          );
      });
    return () => {
      active = false;
    };
  }, [imageId]);
  if (!initial)
    return error ? <p role="alert">{error}</p> : <p>Načítám editor…</p>;
  return (
    <EditImageModal
      open
      initial={initial}
      busy={busy}
      error={error}
      onClose={() => {
        if (!busy) close();
      }}
      onSave={async (payload) => {
        setBusy(true);
        setError(null);
        try {
          if (payload.replacementFile)
            await updateMyImageFile({ imageId, file: payload.replacementFile });
          await updateMyImageMetadata(payload);
          close();
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Fotku se nepodařilo uložit.",
          );
          setBusy(false);
        }
      }}
    />
  );
}
