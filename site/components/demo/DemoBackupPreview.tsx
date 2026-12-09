import { useState } from "react";
import { createPortal } from "react-dom";
import { PassphraseModal } from "../../../src/components/common/dialogs/PassphraseModal";

export function DemoBackupPreview({
  onClose,
  onComplete,
}: {
  onClose: () => void;
  onComplete: () => void;
}) {
  const [error, setError] = useState("");
  return createPortal(
    <PassphraseModal
      mode="import"
      demoPreview
      onCancel={onClose}
      error={error}
      onErrorClear={() => setError("")}
      onSubmit={(value) => {
        if (value === "demo") onComplete();
        else setError("Use the sample passphrase demo.");
      }}
    />,
    document.body,
  );
}
