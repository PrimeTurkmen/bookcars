"use client";

import { useRef, useState } from "react";
import { Button, Label } from "@/components/ui";
import { Modal, ModalCancel, ModalError, ModalFooter } from "@/components/ui/Modal";
import { CENTERED_FRAME, MAX_ZOOM, MIN_ZOOM, frameWindow, isCentered, normalizeFrame, type PhotoFrame, type WebsiteCarPhoto } from "@/modules/fleet/website";

/**
 * Frames one photo inside the website's 4:3 car card: drag to move, slider to zoom.
 * The preview uses the same window maths as the server-made card, so it matches the website.
 */
export function PhotoFrameEditor({ photo, carName, onClose, onSave }: {
  photo: WebsiteCarPhoto;
  carName: string;
  onClose: () => void;
  onSave: (frame: PhotoFrame) => Promise<void>;
}) {
  const initial = normalizeFrame(photo.frame);
  const [frame, setFrame] = useState<PhotoFrame>(initial);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ px: number; py: number; frame: PhotoFrame } | null>(null);
  const changed = frame.x !== initial.x || frame.y !== initial.y || frame.zoom !== initial.zoom;

  const view = size ? frameWindow(size.w, size.h, frame) : null;
  const photoStyle = size && view ? {
    width: `${(size.w / view.width) * 100}%`,
    height: `${(size.h / view.height) * 100}%`,
    left: `${(-view.left / view.width) * 100}%`,
    top: `${(-view.top / view.height) * 100}%`,
  } : undefined;

  function move(event: React.PointerEvent) {
    if (!drag.current || !size || !box.current) return;
    const start = drag.current;
    const rect = box.current.getBoundingClientRect();
    const startView = frameWindow(size.w, size.h, start.frame);
    // Pointer travel in screen pixels → travel in photo pixels → new position in percent.
    const slackX = size.w - startView.width;
    const slackY = size.h - startView.height;
    const dx = -(event.clientX - start.px) * (startView.width / rect.width);
    const dy = -(event.clientY - start.py) * (startView.height / rect.height);
    setFrame(normalizeFrame({
      x: Math.abs(slackX) < 1 ? start.frame.x : start.frame.x + (dx / slackX) * 100,
      y: Math.abs(slackY) < 1 ? start.frame.y : start.frame.y + (dy / slackY) * 100,
      zoom: start.frame.zoom,
    }));
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(frame);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the framing");
      setSaving(false);
    }
  }

  return (
    <Modal title="Adjust photo" subtitle={`${carName} · this is how the website card shows it`} onClose={onClose} width="lg" busy={saving} protectChanges hasChanges={changed}>
      <div className="space-y-4">
        <div
          ref={box}
          data-testid="photo-frame"
          className="relative aspect-4/3 w-full cursor-grab touch-none select-none overflow-hidden rounded-card border border-line bg-black active:cursor-grabbing"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { px: event.clientX, py: event.clientY, frame };
          }}
          onPointerMove={move}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photo.url} alt="" aria-hidden draggable={false} className="absolute inset-0 h-full w-full scale-110 object-cover opacity-75 blur-xl" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={photo.url}
            alt={photo.name}
            draggable={false}
            onLoad={(event) => setSize({ w: event.currentTarget.naturalWidth, h: event.currentTarget.naturalHeight })}
            className={photoStyle ? "absolute max-w-none" : "absolute inset-0 h-full w-full object-cover"}
            style={photoStyle}
          />
        </div>

        <div>
          <Label>Zoom</Label>
          <input
            type="range"
            name="zoom"
            aria-label="Zoom"
            min={MIN_ZOOM}
            max={MAX_ZOOM}
            step={0.01}
            value={frame.zoom}
            onChange={(event) => setFrame(normalizeFrame({ ...frame, zoom: Number(event.target.value) }))}
            className="w-full accent-brand-600"
          />
          <p className="mt-1 text-xs text-ink-3">Drag the photo to move it. Slide left to show more of the photo, right to zoom in.</p>
        </div>

        {error && <ModalError>{error}</ModalError>}

        <ModalFooter>
          <Button type="button" variant="secondary" disabled={saving || isCentered(frame)} onClick={() => setFrame(CENTERED_FRAME)}>Centre</Button>
          <ModalCancel>Cancel</ModalCancel>
          <Button type="button" disabled={saving || !changed} onClick={save}>{saving ? "Saving…" : "Save"}</Button>
        </ModalFooter>
      </div>
    </Modal>
  );
}
