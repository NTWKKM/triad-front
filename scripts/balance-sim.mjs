#!/usr/bin/env node
import os from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import {
  aggregateBalanceReport,
  buildMatchSchedule,
  runHeadlessMatch,
} from '../packages/shared/dist/index.js';

function parseArgs(argv) {
  const opts = {
    cross: 150, // per ordered pair -> 6 * 150 = 900 cross games
    mirror: 50, // per race -> 3 * 50 = 150 mirror games (total = 1,050)
    seed: 10000,
    maxSeconds: 1200,
    workers: Math.max(1, Math.min(os.cpus().length, 8)),
    json: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--cross' && argv[i + 1]) opts.cross = Number(argv[++i]);
    else if (arg === '--mirror' && argv[i + 1]) opts.mirror = Number(argv[++i]);
    else if (arg === '--seed' && argv[i + 1]) opts.seed = Number(argv[++i]);
    else if (arg === '--max-seconds' && argv[i + 1]) opts.maxSeconds = Number(argv[++i]);
    else if (arg === '--workers' && argv[i + 1]) opts.workers = Math.max(1, Number(argv[++i]));
    else if (arg === '--json') opts.json = true;
  }
  return opts;
}

function pct(v) {
  return `${(v * 100).toFixed(1)}%`;
}

function sec(v) {
  if (v === null || v === undefined) return 'n/a';
  const m = Math.floor(v / 60);
  const s = Math.round(v % 60);
  return `${v.toFixed(1)}s (${m}m${String(s).padStart(2, '0')}s)`;
}

function printReport(report, elapsedMs) {
  console.log('===============================================================');
  console.log(`TRIAD FRONT — HEADLESS BALANCE REPORT (${report.totalGames} games in ${(elapsedMs / 1000).toFixed(2)}s)`);
  console.log('===============================================================');
  console.log(
    `Games: ${report.crossGames} cross + ${report.mirrorGames} mirror | Timeouts: ${report.timeouts} (${pct(report.timeoutRate)})`
  );
  console.log(
    `Duration: avg ${sec(report.avgDurationSeconds)} | median ${sec(report.medianDurationSeconds)} | p95 ${sec(report.p95DurationSeconds)}`
  );
  console.log(
    `Center capture matches: ${pct(report.centerCaptureMatchRate)} | Avg Power Cards/side: ${report.avgPowerCardsPerSide.toFixed(2)}`
  );
  console.log(
    `Mid Boss: spawned ${pct(report.bossSpawnMatchRate)} | recruited ${pct(report.bossRecruitMatchRate)} | recruiter win rate: ${
      report.bossRecruiterWinRate === null ? 'n/a' : pct(report.bossRecruiterWinRate)
    }`
  );
  console.log(`Ultimates cast in matches: ${pct(report.ultimateMatchRate)}`);
  console.log('');

  console.log('--- RACE SUMMARY (Cross-Matchup) ---');
  for (const raceId of ['human', 'swarm', 'mech']) {
    const r = report.races[raceId];
    console.log(
      `${raceId.padEnd(6)} | WR: ${pct(r.crossWinRate).padStart(5)} (${r.crossWins}W-${r.crossLosses}L-${r.crossTimeouts}T) | ` +
        `T2: ${pct(r.tech2Rate).padStart(5)} @ ${sec(r.avgTech2Seconds).padEnd(15)} | ` +
        `T3: ${pct(r.tech3Rate).padStart(5)} @ ${sec(r.avgTech3Seconds).padEnd(15)} | ` +
        `Ctr: ${pct(r.avgCenterControlRate).padStart(5)} | Ult: ${pct(r.ultimateCastRate).padStart(5)} (${r.avgUltimateCasts.toFixed(2)}/g) | Boss: ${pct(r.bossRecruitRate).padStart(5)}`
    );
  }
  console.log('');

  console.log('--- MATCHUP MATRIX (Symmetric Left/Right) ---');
  for (const m of report.matchups) {
    console.log(
      `${m.matchup.padEnd(15)} | ${m.raceA} WR: ${pct(m.raceAWinRate).padStart(5)} (${m.raceAWins}-${m.raceBWins}, ${m.timeouts}T) | ` +
        `avg ${sec(m.avgDurationSeconds)} | med ${sec(m.medianDurationSeconds)} | p95 ${sec(m.p95DurationSeconds)}`
    );
  }
  console.log('');

  console.log('--- MIRROR SIDE SYMMETRY ---');
  for (const m of report.mirrors) {
    console.log(
      `${m.race.padEnd(6)} mirror | Left WR: ${pct(m.leftWinRate).padStart(5)} (${m.leftWins}L-${m.rightWins}R, ${m.timeouts}T)`
    );
  }
  console.log('===============================================================');
}

if (!isMainThread) {
  const specs = workerData;
  const results = specs.map((spec) => runHeadlessMatch(spec));
  parentPort.postMessage(results);
} else {
  const opts = parseArgs(process.argv.slice(2));
  const schedule = buildMatchSchedule({
    crossGamesPerOrderedPair: opts.cross,
    mirrorGamesPerRace: opts.mirror,
    baseSeed: opts.seed,
    maxSeconds: opts.maxSeconds,
  });

  const startedAt = Date.now();
  const workerCount = Math.min(opts.workers, schedule.length);

  if (workerCount <= 1) {
    const results = schedule.map((spec) => runHeadlessMatch(spec));
    const report = aggregateBalanceReport(results);
    const elapsedMs = Date.now() - startedAt;
    if (opts.json) {
      console.log(JSON.stringify({ elapsedMs, report }, null, 2));
    } else {
      printReport(report, elapsedMs);
    }
  } else {
    const chunks = Array.from({ length: workerCount }, () => []);
    for (let i = 0; i < schedule.length; i++) {
      chunks[i % workerCount].push(schedule[i]);
    }

    const promises = chunks.map(
      (chunk) =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: chunk });
          worker.on('message', resolve);
          worker.on('error', reject);
          worker.on('exit', (code) => {
            if (code !== 0) reject(new Error(`Worker exited with code ${code}`));
          });
        })
    );

    const chunkResults = await Promise.all(promises);
    const results = chunkResults.flat();
    const report = aggregateBalanceReport(results);
    const elapsedMs = Date.now() - startedAt;
    if (opts.json) {
      console.log(JSON.stringify({ elapsedMs, report }, null, 2));
    } else {
      printReport(report, elapsedMs);
    }
  }
}
