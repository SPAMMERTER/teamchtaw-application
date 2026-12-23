"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useCopy } from "@/lib/i18n";
import { X } from "lucide-react";
export function Modal({
  open,
  onClose,
  title,
  children,
  className,
  contentRef,
  onCloseAutoFocus,
  overlayClassName,
  onOverlayPointerDown,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
  contentRef?: React.Ref<HTMLDivElement>;
  onCloseAutoFocus?: React.ComponentProps<typeof Dialog.Content>["onCloseAutoFocus"];
  overlayClassName?: string;
  onOverlayPointerDown?: React.PointerEventHandler<HTMLDivElement>;
}) {
  const { t } = useCopy();
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        if (!v) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay onPointerDown={onOverlayPointerDown} className={`modal-overlay${overlayClassName ? ` ${overlayClassName}` : ""}`} />
        <Dialog.Content ref={contentRef} onCloseAutoFocus={onCloseAutoFocus} className={`modal-content${className ? ` ${className}` : ""}`} aria-describedby={undefined}>
          <div className="row between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-button" aria-label={t("Fermer")}>
              <X size={20} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
