const assert = require('assert');
const path = require('path');

// Mock minimal localStorage for Node test environment
const memStore = {};
global.localStorage = {
  getItem: (k) => (k in memStore ? memStore[k] : null),
  setItem: (k, v) => { memStore[k] = String(v); },
  removeItem: (k) => { delete memStore[k]; },
};

require(path.join(__dirname, '..', 'js', 'scoringEngine.js'));
require(path.join(__dirname, '..', 'js', 'storage.js'));
require(path.join(__dirname, '..', 'js', 'pdfExport.js'));

const Engine = global.ScoreBoardEngine;
const Storage = global.ScoreBoardStorage;
const PdfExport = global.ScoreBoardPdfExport;

function makeSampleMatch(overs = 5, playersPerTeam = 6) {
  return {
    id: 'MATCH-TEST-1',
    title: 'Tape Ball Test Match',
    format: overs + ' Overs',
    overs,
    playersPerTeam,
    teamA: { name: 'Karachi Strikers', initials: 'KRS', players: ['Ali', 'Bilal', 'Usman', 'Hamza', 'Zain', 'Saad'] },
    teamB: { name: 'Lahore Falcons', initials: 'LHF', players: ['Fakhar', 'Raza', 'Umar', 'Asif', 'Kashif', 'Tariq'] },
    tossWinner: 'Karachi Strikers',
    tossDecision: 'Bat First',
    rules: { wideRuns: 1, wideReball: true, noBallRuns: 1, noBallReball: true, maxOversPerBowler: 2, retiredAllowed: true },
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}

test('Dot balls, boundaries, odd runs, and strike rotation', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  // Ball 1: Dot
  state = Engine.recordDelivery(state, { type: 'runs', runs: 0 });
  assert.strictEqual(state.innings[0].legalBalls, 1);
  assert.strictEqual(state.innings[0].striker, 'Ali');
  // Ball 2: 1 run -> rotates strike to Bilal
  state = Engine.recordDelivery(state, { type: 'runs', runs: 1 });
  assert.strictEqual(state.innings[0].runs, 1);
  assert.strictEqual(state.innings[0].striker, 'Bilal');
  // Ball 3: 4 runs -> stays Bilal
  state = Engine.recordDelivery(state, { type: 'runs', runs: 4 });
  assert.strictEqual(state.innings[0].runs, 5);
  assert.strictEqual(state.innings[0].batters['Bilal'].fours, 1);
  assert.strictEqual(state.innings[0].striker, 'Bilal');
  // Ball 4: 6 runs -> stays Bilal
  state = Engine.recordDelivery(state, { type: 'runs', runs: 6 });
  assert.strictEqual(state.innings[0].runs, 11);
  assert.strictEqual(state.innings[0].batters['Bilal'].sixes, 1);
});

test('Wides and No-Balls do not count as legal balls when re-ball is enabled', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, { type: 'wide', runs: 0 });
  assert.strictEqual(state.innings[0].runs, 1);
  assert.strictEqual(state.innings[0].legalBalls, 0);
  assert.strictEqual(state.innings[0].extras.wides, 1);

  state = Engine.recordDelivery(state, { type: 'noBall', runs: 4 });
  assert.strictEqual(state.innings[0].runs, 6);
  assert.strictEqual(state.innings[0].legalBalls, 0);
  assert.strictEqual(state.innings[0].extras.noBalls, 1);
  assert.strictEqual(state.innings[0].batters['Ali'].runs, 4);
});

test('Byes and Leg-Byes count as legal balls with 0 bowler runs', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, { type: 'bye', runs: 1 });
  assert.strictEqual(state.innings[0].legalBalls, 1);
  assert.strictEqual(state.innings[0].runs, 1);
  assert.strictEqual(state.innings[0].extras.byes, 1);
  assert.strictEqual(state.innings[0].bowlers['Fakhar'].runs, 0);
  assert.strictEqual(state.innings[0].striker, 'Bilal');
});

test('Over completion rotates strike and records maiden over', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  for (let i = 0; i < 6; i++) {
    state = Engine.recordDelivery(state, { type: 'runs', runs: 0 });
  }
  assert.strictEqual(Engine.formatOvers(state.innings[0].legalBalls), '1.0');
  assert.strictEqual(state.innings[0].bowlers['Fakhar'].maidens, 1);
  assert.strictEqual(state.innings[0].striker, 'Bilal'); // Rotated at over end
  assert.strictEqual(state.innings[0].needsNewBowler, true);
});

test('Run Out of non-striker does not credit bowler and keeps striker', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, {
    type: 'wicket',
    dismissalType: 'Run Out',
    dismissedSide: 'nonStriker',
    runs: 0,
    incomingBatter: 'Usman',
  });
  assert.strictEqual(state.innings[0].wickets, 1);
  assert.strictEqual(state.innings[0].bowlers['Fakhar'].wickets, 0);
  assert.strictEqual(state.innings[0].batters['Bilal'].out, true);
  assert.strictEqual(state.innings[0].striker, 'Ali');
  assert.strictEqual(state.innings[0].nonStriker, 'Usman');
});

test('CRR, RRR, Target, Balls Remaining, and 0 balls remaining safety', () => {
  assert.strictEqual(Engine.calcCRR(30, 12), '15.00'); // 12 balls = 2.0 overs
  assert.strictEqual(Engine.calcCRR(10, 4), '15.00'); // 4 balls = 0.666 overs (NOT 0.4!)
  assert.strictEqual(Engine.calcRRR(12, 6), '12.00');
  assert.strictEqual(Engine.calcRRR(12, 0), 'N/A'); // Safe when 0 balls left
  assert.strictEqual(Engine.calcRRR(0, 6), 'N/A'); // Safe when chase complete
});

test('Undo restores exact previous match state', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, { type: 'runs', runs: 6 });
  state = Engine.recordDelivery(state, { type: 'runs', runs: 1 });
  assert.strictEqual(state.innings[0].runs, 7);
  assert.strictEqual(state.innings[0].striker, 'Bilal');

  state = Engine.undoLastBall(state);
  assert.strictEqual(state.innings[0].runs, 6);
  assert.strictEqual(state.innings[0].striker, 'Ali');
});

test('Innings completion, 2nd innings chase, and match result', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(1, 6)); // 1 over match
  for (let i = 0; i < 6; i++) {
    state = Engine.recordDelivery(state, { type: 'runs', runs: 2 });
  }
  assert.strictEqual(state.status, 'INNINGS BREAK');
  assert.strictEqual(state.target, 13);

  state = Engine.startSecondInnings(state, 'Fakhar', 'Raza', 'Ali');
  assert.strictEqual(state.status, 'LIVE');
  state = Engine.recordDelivery(state, { type: 'runs', runs: 6 });
  state = Engine.recordDelivery(state, { type: 'runs', runs: 6 });
  state = Engine.recordDelivery(state, { type: 'runs', runs: 1 });
  assert.strictEqual(state.status, 'COMPLETED');
  assert.strictEqual(state.winnerTeam, 'Lahore Falcons');
  assert.strictEqual(state.resultText, 'Lahore Falcons won by 5 wickets');

  // Verify over summaries & match summary
  assert.strictEqual(state.innings[0].overSummaries.length, 1);
  assert.strictEqual(state.innings[0].overSummaries[0].runs, 12);
  const mSum = Engine.getMatchSummary(state);
  assert.strictEqual(mSum.bestBatter.name, 'Fakhar');
  assert.strictEqual(mSum.bestBatter.runs, 13);
});

test('Tournament Points Table & NRR calculation from saved matches', () => {
  const m = makeSampleMatch(2, 6);
  m.tournamentId = 'TOUR-1';
  Storage.upsertTeam({ id: 'T1', name: 'Karachi Strikers', initials: 'KRS' });
  Storage.upsertTeam({ id: 'T2', name: 'Lahore Falcons', initials: 'LHF' });
  Storage.upsertMatch(m);

  let st = Engine.createInitialMatchState(m);
  for (let i = 0; i < 12; i++) st = Engine.recordDelivery(st, { type: 'runs', runs: 1 }); // 12/0 in 2.0 ov
  st = Engine.startSecondInnings(st, 'Fakhar', 'Raza', 'Ali');
  st = Engine.recordDelivery(st, { type: 'runs', runs: 6 });
  st = Engine.recordDelivery(st, { type: 'runs', runs: 6 });
  st = Engine.recordDelivery(st, { type: 'runs', runs: 1 }); // 13/0 in 0.3 ov
  Storage.saveScoringState(m.id, st);

  const table = Storage.computeTournamentPointsTable({
    id: 'TOUR-1',
    oversPerMatch: 2,
    pointsWin: 2,
    pointsTie: 1,
    pointsNR: 1,
    teamIds: ['T1', 'T2'],
  });
  assert.strictEqual(table[0].teamName, 'Lahore Falcons');
  assert.strictEqual(table[0].points, 2);
  assert.ok(table[0].nrr > 0);
  assert.ok(table[1].nrr < 0);
});

test('Offline PDF 1.4 scorecard generation from local match data', () => {
  const m = makeSampleMatch(2, 6);
  let st = Engine.createInitialMatchState(m);
  st = Engine.recordDelivery(st, { type: 'runs', runs: 4 });
  st = Engine.endInningsManually(st);
  st = Engine.startSecondInnings(st, 'Fakhar', 'Raza', 'Ali');
  st = Engine.recordDelivery(st, { type: 'runs', runs: 6 });

  const built = PdfExport.buildPdfBlob(m, st);
  assert.ok(built.raw.startsWith('%PDF-1.4\n'));
  assert.ok(built.raw.endsWith('%%EOF'));
  assert.ok(built.raw.indexOf('Karachi Strikers vs Lahore Falcons') !== -1);
  assert.ok(built.raw.indexOf('xref') !== -1);
});

console.log('\nAll ' + passed + ' Tape Ball Cricket Engine & Tournament tests passed!');

test('Defer opening selection blocks scoring until striker, non-striker, and bowler are chosen', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6), { deferSelection: true });
  assert.strictEqual(state.innings[0].striker, '');
  assert.strictEqual(state.innings[0].nonStriker, '');
  assert.strictEqual(state.innings[0].currentBowler, '');
  assert.strictEqual(Engine.canScoreDelivery(state), false);

  // Attempted delivery must be ignored
  const blocked = Engine.recordDelivery(state, { type: 'runs', runs: 4 });
  assert.strictEqual(blocked.innings[0].runs, 0);
  assert.strictEqual(blocked.innings[0].legalBalls, 0);

  // Same striker & non-striker must be rejected
  const samePlayers = Engine.setOpeningPlayers(state, 'Ali', 'Ali', 'Fakhar');
  assert.strictEqual(Engine.canScoreDelivery(samePlayers), false);

  state = Engine.setOpeningPlayers(state, 'Ali', 'Bilal', 'Fakhar');
  assert.strictEqual(Engine.canScoreDelivery(state), true);
  state = Engine.recordDelivery(state, { type: 'runs', runs: 4 });
  assert.strictEqual(state.innings[0].runs, 4);
  assert.strictEqual(state.lastEvent.isFour, true);
});

test('Wicket without incoming batter pauses scoring until selectNextBatter is called', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, { type: 'wicket', dismissalType: 'Bowled', runs: 0 });
  assert.strictEqual(state.innings[0].needsNextBatter, true);
  assert.strictEqual(Engine.canScoreDelivery(state), false);

  // Scoring is blocked while waiting for next batter
  const blocked = Engine.recordDelivery(state, { type: 'runs', runs: 1 });
  assert.strictEqual(blocked.innings[0].runs, 0);

  // Selecting already-batting or out player is rejected
  const invalid = Engine.selectNextBatter(state, 'Ali');
  assert.strictEqual(invalid.innings[0].needsNextBatter, true);

  state = Engine.selectNextBatter(state, 'Usman');
  assert.strictEqual(state.innings[0].needsNextBatter, false);
  assert.strictEqual(state.innings[0].striker, 'Usman');
  assert.strictEqual(Engine.canScoreDelivery(state), true);
});

test('Completed over separates balls into overSummaries and blocks next over until new bowler', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  for (let i = 0; i < 6; i++) {
    state = Engine.recordDelivery(state, { type: 'runs', runs: i === 1 ? 4 : 0 });
  }
  assert.strictEqual(Engine.formatOvers(state.innings[0].legalBalls), '1.0');
  assert.strictEqual(state.innings[0].needsNewBowler, true);
  assert.strictEqual(state.innings[0].overSummaries.length, 1);
  assert.strictEqual(state.innings[0].overSummaries[0].balls.length, 6);
  assert.strictEqual(state.innings[0].currentOverDeliveries.length, 0);
  assert.strictEqual(Engine.canScoreDelivery(state), false);

  state = Engine.changeBowler(state, 'Raza');
  assert.strictEqual(state.innings[0].needsNewBowler, false);
  assert.strictEqual(Engine.canScoreDelivery(state), true);
  state = Engine.recordDelivery(state, { type: 'runs', runs: 6 });
  assert.strictEqual(Engine.formatOvers(state.innings[0].legalBalls), '1.1');
  assert.strictEqual(state.innings[0].currentOverDeliveries.length, 1);
  assert.strictEqual(state.lastEvent.isSix, true);
});

test('Hat-trick detection and deliverySeq undo safety', () => {
  let state = Engine.createInitialMatchState(makeSampleMatch(5, 6));
  state = Engine.recordDelivery(state, { type: 'wicket', dismissalType: 'Bowled', incomingBatter: 'Usman' });
  state = Engine.recordDelivery(state, { type: 'wicket', dismissalType: 'LBW', incomingBatter: 'Hamza' });
  assert.strictEqual(state.lastEvent.isHatTrick, false);
  state = Engine.recordDelivery(state, { type: 'wicket', dismissalType: 'Caught', incomingBatter: 'Zain' });
  assert.strictEqual(state.lastEvent.isHatTrick, true);

  const seqBeforeUndo = state.deliverySeq;
  state = Engine.undoLastBall(state);
  assert.strictEqual(state.deliverySeq, seqBeforeUndo - 1);
  assert.strictEqual(state.innings[0].wickets, 2);
});
