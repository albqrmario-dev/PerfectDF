// A completed or cancelled job must never replace a newer operation's result.
export function createOperationController({ context, cancelled }) {
  let active = null;

  function cancel() {
    const job = active;
    active = null;
    job?.controller.abort();
    cancelled(job);
  }

  return {
    get active() { return active; },
    begin() {
      cancel();
      const { revision, source, tool, tab } = context();
      active = { revision, source, tool, tab, controller: new AbortController() };
      return active;
    },
    cancel,
    isCurrent(job) {
      const current = context();
      return Boolean(job && active === job && !job.controller.signal.aborted
        && job.source === current.source && job.tool === current.tool
        && (!job.officeSource || job.officeSource === current.officeSource));
    },
    finish(job) {
      if (active !== job) return false;
      active = null;
      return true;
    },
  };
}
