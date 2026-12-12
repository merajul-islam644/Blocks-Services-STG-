import { Modal } from "./Modal";

// Generic confirmation dialog. The confirm button adapts to the action:
// danger styling + a destructive verb for deletions, a normal primary button
// with the actual verb for anything else (create, enable, switch, save...).
export function ConfirmDialog({
  confirmLabel = "Confirm",
  danger = true,
  message,
  onCancel,
  onConfirm,
  title
}: {
  confirmLabel?: string;
  danger?: boolean;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
  title: string;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <p>{message}</p>
      <div className="modal-actions">
        <button className="icon-button" onClick={onCancel}>Cancel</button>
        <button className={danger ? "primary-button danger" : "primary-button"} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </Modal>
  );
}
