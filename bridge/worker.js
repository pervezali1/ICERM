// Bridge Master: the computer's thinking, off the page's main thread so the screen never freezes.
// The page sends a job and gets the answer back; the same code runs on the page if workers are unavailable.
/* global importScripts */
importScripts("engine.js", "bidding.js", "solver.js", "play.js", "game.js", "analysis.js", "puzzles.js", "field.js", "daily.js", "pbn.js");

self.onmessage = e => {
  const job = e.data;
  try {
    const result = run(job, (done, total) => self.postMessage({ id: job.id, progress: [done, total] }));
    self.postMessage({ id: job.id, result });
  } catch (err) {
    self.postMessage({ id: job.id, error: String((err && err.message) || err) });
  }
};

// app.js runs the same jobs itself when a worker cannot be started.
function run(job, onProgress) {
  const Game = self.BridgeGame, A = self.BridgeAnalysis;
  switch (job.type) {
    case "card": return Game.computerCard(job.G, job.seat, job.level);
    case "analyse": return Game.coachAnalyse(job.G, job.seat, job.opts);
    case "check": return A.checkPlay(Game.fromRecord(job.rec), { onProgress });
    case "table": return A.makeable(job.hands0, { onProgress });
    case "field": return self.BridgeField.run(job.deal, onProgress);          // eight computer tables (version 8)
    case "daily-puzzle": return self.BridgeDaily.puzzle(job.key);             // the puzzle of the day for a date
    case "leads": return A.leadTable(job.hands0, job.trump, job.declarer, { onProgress });   // every opening lead (version 9)
    default: throw new Error("Unknown job " + job.type);
  }
}
