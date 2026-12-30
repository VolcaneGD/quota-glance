// The main process emits a one-shot batch only after RPC confirmation.
(function (root) {
  class RecoveryTracker {
    update(snapshot) {
      return Boolean(snapshot?.confirmedRecoveries?.length);
    }
  }
  if (typeof module === 'object') module.exports = { RecoveryTracker };
  else root.RecoveryTracker = RecoveryTracker;
})(typeof window === 'object' ? window : globalThis);
