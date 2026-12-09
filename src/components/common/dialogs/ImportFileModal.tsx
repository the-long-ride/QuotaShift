import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import {
  importSelectionError,
  readEncryptedImportFile,
} from "../../../utils/common/backup/import-file";
import { ImportBackupIcon, ImportCredentialsIcon } from "../settings-controls/SettingsDataIcons";
import { SettingsCloseIcon } from "../settings-controls/SettingsIcons";
import { Tooltip } from "../Tooltip";

export type ImportKind = "backup" | "credentials";

interface Props {
  kind: ImportKind;
  demoPreview?: boolean;
  onClose: () => void;
  onImport: (content: string) => void;
}

export function ImportFileModal({ kind, demoPreview = false, onClose, onImport }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const active = useRef(false);
  const pending = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const title = kind === "credentials" ? "Import credentials" : "Import backup";

  useEffect(() => {
    const node = dialog.current;
    const picker = input.current;
    if (!node) return;
    active.current = true;
    node.showModal();
    const onPickerCancel = () => {
      void invoke("show_dashboard").catch(() => {});
    };
    picker?.addEventListener("cancel", onPickerCancel);
    return () => {
      active.current = false;
      picker?.removeEventListener("cancel", onPickerCancel);
      node.close();
    };
  }, []);

  function dismiss() {
    active.current = false;
    onClose();
  }

  function selectFiles(files: FileList) {
    if (pending.current || demoPreview) return;
    const selected = Array.from(files);
    const problem = importSelectionError(selected);
    setError(problem ?? "");
    setFile(problem ? null : selected[0]);
  }

  async function continueImport() {
    if (!file || pending.current) return;
    pending.current = true;
    setReading(true);
    setError("");
    try {
      const content = await readEncryptedImportFile(file);
      if (!active.current) return;
      // Only hand off ciphertext after an explicit Continue.
      onImport(content);
    } catch (err) {
      if (active.current) {
        setError(err instanceof Error ? err.message : "Could not read the selected file.");
      }
    } finally {
      pending.current = false;
      if (active.current) setReading(false);
    }
  }

  return createPortal(
    <dialog
      ref={dialog}
      className="dialog-box import-file-modal"
      aria-labelledby="import-file-title"
      aria-describedby="import-file-description"
      data-no-window-drag
      data-tooltip-scope
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      }}
    >
      <header className="import-file-header">
        <h2 id="import-file-title">{title}</h2>
        <button
          type="button"
          className="dialog-btn dialog-btn--secondary import-file-close"
          aria-label="Close import dialog"
          data-tooltip="Close import dialog"
          onClick={dismiss}
        >
          <SettingsCloseIcon />
        </button>
      </header>
      <p id="import-file-description" className="import-file-description">
        {demoPreview
          ? "Use the built-in sample. The demo does not read your files."
          : kind === "credentials"
            ? "Choose an encrypted credentials file to restore accounts."
            : "Choose an encrypted backup file to restore accounts and settings."}{" "}
        You will enter the passphrase in the next step.
      </p>
      {!demoPreview && (
        <input
          ref={input}
          type="file"
          accept=".json,.enc"
          hidden
          onChange={(event) => {
            const files = event.currentTarget.files;
            if (files?.length) selectFiles(files);
            event.currentTarget.value = "";
          }}
        />
      )}
      <button
        type="button"
        className="import-file-drop-zone"
        data-dragging={dragging}
        aria-label={
          demoPreview ? "Load sample backup" : file ? "Choose a different file" : "Choose a file"
        }
        data-tooltip={
          demoPreview
            ? "Use the built-in sample backup"
            : file
              ? "Browse for another file"
              : "Browse for an encrypted file"
        }
        disabled={reading}
        onClick={() => {
          if (demoPreview) {
            setFile(
              new File(
                ['{"salt":"sample","iv":"sample","data":"sample"}'],
                "quotashift-sample.enc",
              ),
            );
          } else input.current?.click();
        }}
        onDragOver={(event) => {
          event.preventDefault();
          const canDrop =
            !demoPreview && !pending.current && event.dataTransfer.types.includes("Files");
          event.dataTransfer.dropEffect = canDrop ? "copy" : "none";
          setDragging(canDrop);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragging(false);
          selectFiles(event.dataTransfer.files);
        }}
      >
        {kind === "credentials" ? <ImportCredentialsIcon /> : <ImportBackupIcon />}
        <strong>
          {file ? file.name : demoPreview ? "Load sample backup" : "Drag and drop your file here"}
        </strong>
        <span>
          {demoPreview
            ? "No real files are accepted"
            : file
              ? "Click or drop another file to replace it"
              : "or click to browse files"}
        </span>
        <small>Encrypted .json or .enc files</small>
      </button>
      <div className="import-file-status" aria-live="polite">
        {file ? "1 file selected" : "No file selected"}
      </div>
      {error && (
        <p className="import-file-error" role="alert">
          {error}
        </p>
      )}
      <div className="dialog-buttons">
        <button
          type="button"
          className="dialog-btn dialog-btn--cancel"
          data-tooltip="Return to Settings"
          onClick={dismiss}
        >
          Cancel
        </button>
        <button
          type="button"
          className="dialog-btn"
          data-tooltip="Continue to the passphrase dialog"
          disabled={!file || reading}
          onClick={() => void continueImport()}
        >
          {reading ? "Reading file…" : "Continue"}
        </button>
      </div>
      <Tooltip scope={dialog} />
    </dialog>,
    document.body,
  );
}
