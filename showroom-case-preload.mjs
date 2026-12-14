// Work on the visible tray only. Turn-by-turn scheduling leaves the main
// thread free for the lid and for a click that arrives before warming finishes.
export function createCasePreloader({idle, prepare, warm, concurrency}) {
  let current;
  function stop() {
    if (!current) return;
    current.cancelled = true;
    current = null;
  }
  function start(jobs) {
    stop();
    if (!jobs.length) return;
    const run = current = {cancelled:false};
    let next = 0;
    async function worker() {
      while (!run.cancelled && next < jobs.length) {
        const job = jobs[next++];
        await idle();
        if (run.cancelled) return;
        try {
          const result = await prepare(job);
          if (run.cancelled || !result) continue;
          await idle();
          if (!run.cancelled) warm(result);
        } catch {
          // A missed speculative request is retried by the normal reader.
        }
      }
    }
    for (let i = 0; i < concurrency; i++) void worker();
  }
  return {start, stop};
}

// Skip oversized sprite sheets and leave room in the regular texture cache
// for whatever the visitor actually picks. Never evict the first row just
// to warm the last one.
export function casePreloadJobs(cards, bytes, budget, effectLimit, hasEffects) {
  const jobs = [];
  for (const card of cards) {
    const size = bytes(card);
    if (size > budget || size > 12 * 1024 * 1024) continue;
    budget -= size;
    const effects = hasEffects(card) && effectLimit > 0;
    if (effects) effectLimit--;
    jobs.push({card, effects});
  }
  return jobs;
}
