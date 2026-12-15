/**
 * ScoreBoard AI — Local Tape Ball Cricket Rules Engine
 * Pure deterministic state transitions (works in Browser & Node.js).
 */
(function (root) {
  'use strict';

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function getBallsPerOver(stateOrBpo) {
    if (typeof stateOrBpo === 'number' && stateOrBpo > 0) return stateOrBpo;
    if (stateOrBpo && stateOrBpo.rules && Number(stateOrBpo.rules.ballsPerOver) > 0) {
      return Number(stateOrBpo.rules.ballsPerOver);
    }
    return 6;
  }

  function formatOvers(legalBalls, ballsPerOver) {
    var bpo = getBallsPerOver(ballsPerOver);
    var balls = Math.max(0, Number(legalBalls) || 0);
    return Math.floor(balls / bpo) + '.' + (balls % bpo);
  }

  function calcCRR(runs, legalBalls, ballsPerOver) {
    var bpo = getBallsPerOver(ballsPerOver);
    if (!legalBalls || legalBalls <= 0) return '0.00';
    return (runs / (legalBalls / bpo)).toFixed(2);
  }

  function calcRRR(runsRequired, ballsRemaining, ballsPerOver) {
    var bpo = getBallsPerOver(ballsPerOver);
    if (!ballsRemaining || ballsRemaining <= 0 || runsRequired <= 0) return 'N/A';
    return ((runsRequired * bpo) / ballsRemaining).toFixed(2);
  }

  function calcProjectedScore(runs, legalBalls, totalScheduledBalls) {
    if (!legalBalls || legalBalls <= 0) return 0;
    return Math.round((runs / legalBalls) * totalScheduledBalls);
  }

  function calcStrikeRate(runs, balls) {
    if (!balls || balls <= 0) return '0.0';
    return ((runs / balls) * 100).toFixed(1);
  }

  function calcEconomy(runs, balls, ballsPerOver) {
    var bpo = getBallsPerOver(ballsPerOver);
    if (!balls || balls <= 0) return '0.00';
    return (runs / (balls / bpo)).toFixed(2);
  }

  function createEmptyBatter(name) {
    return {
      name: name,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      retired: false,
      dismissalText: 'not out',
    };
  }

  function createEmptyBowler(name) {
    return {
      name: name,
      balls: 0,
      maidens: 0,
      runs: 0,
      wickets: 0,
      wides: 0,
      noBalls: 0,
      consecutiveWicketBalls: 0,
    };
  }

  function createInnings(battingTeam, bowlingTeam, strikerName, nonStrikerName, bowlerName) {
    var batters = {};
    if (strikerName) batters[strikerName] = createEmptyBatter(strikerName);
    if (nonStrikerName && nonStrikerName !== strikerName) {
      batters[nonStrikerName] = createEmptyBatter(nonStrikerName);
    }

    var bowlers = {};
    if (bowlerName) bowlers[bowlerName] = createEmptyBowler(bowlerName);

    var needsOpening = !(strikerName && nonStrikerName && bowlerName);

    return {
      battingTeam: battingTeam,
      bowlingTeam: bowlingTeam,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      extras: {
        wides: 0,
        noBalls: 0,
        byes: 0,
        legByes: 0,
        penalty: 0,
      },
      striker: strikerName || '',
      nonStriker: nonStrikerName || '',
      currentBowler: bowlerName || '',
      partnership: {
        batter1: strikerName || '',
        batter2: nonStrikerName || '',
        runs: 0,
        balls: 0,
      },
      partnerships: [],
      overSummaries: [],
      currentOverDeliveries: [],
      deliveries: [],
      currentOverBowlerRuns: 0,
      currentOverRuns: 0,
      currentOverWickets: 0,
      currentOverExtras: 0,
      currentOverLegalBalls: 0,
      needsOpeningSelection: needsOpening,
      needsNextBatter: false,
      needsNewBowler: false,
      batters: batters,
      bowlers: bowlers,
      fallOfWickets: [],
      commentary: [],
      recentBalls: [],
      completed: false,
    };
  }

  function resolveFirstBattingTeam(match) {
    var nameA = match.teamA.name;
    var nameB = match.teamB.name;
    if (match.tossWinner === nameA) {
      return match.tossDecision === 'Bat First' ? nameA : nameB;
    }
    if (match.tossWinner === nameB) {
      return match.tossDecision === 'Bat First' ? nameB : nameA;
    }
    return nameA;
  }

  function createInitialMatchState(match, setupOptions) {
    var opts = setupOptions || {};
    var firstBat = resolveFirstBattingTeam(match);
    var firstBowl = firstBat === match.teamA.name ? match.teamB.name : match.teamA.name;
    var batTeamObj = firstBat === match.teamA.name ? match.teamA : match.teamB;
    var bowlTeamObj = firstBowl === match.teamA.name ? match.teamA : match.teamB;

    var defer = Boolean(opts.deferSelection);
    var striker = defer ? '' : (opts.striker || (batTeamObj.players && batTeamObj.players[0]) || '');
    var nonStriker = defer ? '' : (opts.nonStriker || (batTeamObj.players && batTeamObj.players[1]) || '');
    var bowler = defer ? '' : (opts.bowler || (bowlTeamObj.players && bowlTeamObj.players[0]) || '');

    var rules = match.rules || {};
    var ballsPerOver = Math.max(1, Number(rules.ballsPerOver || 6));

    return {
      matchId: match.id,
      title: match.title,
      format: match.format,
      oversLimit: Number(match.overs) || 10,
      playersPerTeam: Number(match.playersPerTeam) || 11,
      maxWickets: Math.max(1, (Number(match.playersPerTeam) || 11) - 1),
      rules: {
        ballsPerOver: ballsPerOver,
        wideRuns: Number(rules.wideRuns != null ? rules.wideRuns : 1),
        wideReball: rules.wideReball !== false,
        noBallRuns: Number(rules.noBallRuns != null ? rules.noBallRuns : 1),
        noBallReball: rules.noBallReball !== false,
        maxOversPerBowler: Number(rules.maxOversPerBowler || 0),
        retiredAllowed: rules.retiredAllowed !== false,
        specialRules: rules.specialRules || '',
      },
      currentInningsIndex: 0,
      target: null,
      status: 'LIVE', // 'LIVE' | 'INNINGS BREAK' | 'COMPLETED'
      winnerTeam: '',
      resultText: '',
      playerOfTheMatch: '',
      deliverySeq: 0,
      lastEvent: null,
      innings: [
        createInnings(firstBat, firstBowl, striker, nonStriker, bowler),
      ],
      history: [],
    };
  }

  function ensureBatter(inn, name) {
    if (!name) return null;
    if (!inn.batters[name]) {
      inn.batters[name] = createEmptyBatter(name);
    }
    return inn.batters[name];
  }

  function ensureBowler(inn, name) {
    if (!name) return null;
    if (!inn.bowlers[name]) {
      inn.bowlers[name] = createEmptyBowler(name);
    }
    return inn.bowlers[name];
  }

  function rotateStrike(inn) {
    var temp = inn.striker;
    inn.striker = inn.nonStriker;
    inn.nonStriker = temp;
  }

  function checkMatchOrInningsCompletion(state) {
    var inn = state.innings[state.currentInningsIndex];
    var bpo = getBallsPerOver(state);
    var totalBalls = state.oversLimit * bpo;
    var isAllOut = inn.wickets >= state.maxWickets;
    var isOversDone = inn.legalBalls >= totalBalls;

    if (state.currentInningsIndex === 0) {
      if (isAllOut || isOversDone) {
        inn.completed = true;
        inn.needsNextBatter = false;
        inn.needsNewBowler = false;
        state.target = inn.runs + 1;
        state.status = 'INNINGS BREAK';
      }
      return;
    }

    // 2nd Innings
    if (state.target != null && inn.runs >= state.target) {
      inn.completed = true;
      inn.needsNextBatter = false;
      inn.needsNewBowler = false;
      state.status = 'COMPLETED';
      var wicketsLeft = Math.max(0, state.maxWickets - inn.wickets);
      state.winnerTeam = inn.battingTeam;
      state.resultText =
        inn.battingTeam + ' won by ' + wicketsLeft + ' wicket' + (wicketsLeft === 1 ? '' : 's');
      return;
    }

    if (isAllOut || isOversDone) {
      inn.completed = true;
      inn.needsNextBatter = false;
      inn.needsNewBowler = false;
      state.status = 'COMPLETED';
      var firstInningsRuns = state.innings[0].runs;
      if (inn.runs === firstInningsRuns) {
        state.winnerTeam = 'Match Tied';
        state.resultText = 'Match Tied';
      } else {
        var margin = firstInningsRuns - inn.runs;
        state.winnerTeam = inn.bowlingTeam;
        state.resultText =
          inn.bowlingTeam + ' won by ' + margin + ' run' + (margin === 1 ? '' : 's');
      }
    }
  }

  function pushSnapshot(state) {
    var snap = clone(state);
    delete snap.history;
    state.history.push(snap);
    if (state.history.length > 300) {
      state.history.shift();
    }
  }

  function setOpeningPlayers(prevState, strikerName, nonStrikerName, bowlerName) {
    if (!prevState || prevState.status !== 'LIVE') return prevState;
    if (!strikerName || !nonStrikerName || !bowlerName || strikerName === nonStrikerName) {
      return prevState;
    }
    var state = clone(prevState);
    var inn = state.innings[state.currentInningsIndex];
    inn.striker = strikerName;
    inn.nonStriker = nonStrikerName;
    inn.currentBowler = bowlerName;
    ensureBatter(inn, strikerName);
    ensureBatter(inn, nonStrikerName);
    ensureBowler(inn, bowlerName);
    inn.partnership = {
      batter1: strikerName,
      batter2: nonStrikerName,
      runs: 0,
      balls: 0,
    };
    inn.needsOpeningSelection = false;
    inn.needsNewBowler = false;
    inn.needsNextBatter = false;
    return state;
  }

  function selectNextBatter(prevState, incomingBatterName) {
    if (!prevState || !incomingBatterName) return prevState;
    var state = clone(prevState);
    var inn = state.innings[state.currentInningsIndex];
    if (incomingBatterName === inn.striker || incomingBatterName === inn.nonStriker) {
      return prevState;
    }
    var existing = inn.batters[incomingBatterName];
    if (existing && (existing.out || existing.retired)) {
      return prevState;
    }
    ensureBatter(inn, incomingBatterName);
    if (!inn.striker) inn.striker = incomingBatterName;
    else if (!inn.nonStriker) inn.nonStriker = incomingBatterName;
    inn.partnership = {
      batter1: inn.striker,
      batter2: inn.nonStriker,
      runs: 0,
      balls: 0,
    };
    inn.needsNextBatter = false;
    return state;
  }

  function canScoreDelivery(state) {
    if (!state || state.status !== 'LIVE') return false;
    var inn = state.innings[state.currentInningsIndex];
    if (!inn) return false;
    if (inn.needsOpeningSelection || inn.needsNextBatter || inn.needsNewBowler) return false;
    if (!inn.striker || !inn.nonStriker || !inn.currentBowler) return false;
    return true;
  }

  /**
   * Records a single delivery or match event.
   */
  function recordDelivery(prevState, event) {
    if (!canScoreDelivery(prevState)) return prevState;

    var state = clone(prevState);
    pushSnapshot(state);

    var bpo = getBallsPerOver(state);
    var inn = state.innings[state.currentInningsIndex];
    var rules = state.rules;
    var ev = event || {};
    var type = ev.type || 'runs';
    var runs = Math.max(0, Number(ev.runs) || 0);

    var striker = ensureBatter(inn, inn.striker);
    ensureBatter(inn, inn.nonStriker);
    var bowler = ensureBowler(inn, inn.currentBowler);

    var strikerBefore = inn.striker;
    var nonStrikerBefore = inn.nonStriker;
    var bowlerBefore = inn.currentBowler;

    var isLegalBall = false;
    var runsCompletedForStrike = 0;
    var bowlerRunsThisBall = 0;
    var ballTotalRuns = 0;
    var ballExtras = 0;
    var ballWickets = 0;
    var isFour = false;
    var isSix = false;
    var isHatTrick = false;
    var chipLabel = '0';
    var commentaryText = '';
    var overDisplayBefore = formatOvers(inn.legalBalls, bpo);

    if (!Array.isArray(inn.partnerships)) inn.partnerships = [];
    if (!Array.isArray(inn.overSummaries)) inn.overSummaries = [];
    if (!Array.isArray(inn.currentOverDeliveries)) inn.currentOverDeliveries = [];
    if (!Array.isArray(inn.deliveries)) inn.deliveries = [];
    if (!inn.partnership.batter1) inn.partnership.batter1 = inn.striker;
    if (!inn.partnership.batter2) inn.partnership.batter2 = inn.nonStriker;

    if (type === 'runs') {
      isLegalBall = true;
      runsCompletedForStrike = runs;
      bowlerRunsThisBall = runs;
      ballTotalRuns = runs;
      inn.runs += runs;
      inn.partnership.runs += runs;
      inn.partnership.balls += 1;

      if (striker) {
        striker.runs += runs;
        striker.balls += 1;
        if (runs === 4) { striker.fours += 1; isFour = true; }
        if (runs === 6) { striker.sixes += 1; isSix = true; }
      }
      if (bowler) {
        bowler.balls += 1;
        bowler.runs += runs;
        bowler.consecutiveWicketBalls = 0;
      }
      chipLabel = String(runs);
      commentaryText =
        (bowler ? bowler.name : 'Bowler') +
        ' to ' +
        (striker ? striker.name : 'Batter') +
        ', ' +
        (runs === 0 ? 'dot ball' : runs + ' run' + (runs === 1 ? '' : 's'));
    } else if (type === 'wide') {
      isLegalBall = !rules.wideReball;
      var wideTotal = rules.wideRuns + runs;
      runsCompletedForStrike = runs;
      bowlerRunsThisBall = wideTotal;
      ballTotalRuns = wideTotal;
      ballExtras = wideTotal;
      inn.runs += wideTotal;
      inn.extras.wides += wideTotal;
      inn.partnership.runs += wideTotal;
      if (isLegalBall) inn.partnership.balls += 1;
      if (bowler) {
        bowler.runs += wideTotal;
        bowler.wides += wideTotal;
        if (isLegalBall) bowler.balls += 1;
      }
      chipLabel = runs > 0 ? 'WD+' + runs : 'WD';
      commentaryText =
        (bowler ? bowler.name : 'Bowler') + ' bowls a Wide (' + wideTotal + ' extra)';
    } else if (type === 'noBall') {
      isLegalBall = !rules.noBallReball;
      var nbTotal = rules.noBallRuns + runs;
      runsCompletedForStrike = runs;
      bowlerRunsThisBall = nbTotal;
      ballTotalRuns = nbTotal;
      ballExtras = rules.noBallRuns;
      inn.runs += nbTotal;
      inn.extras.noBalls += rules.noBallRuns;
      inn.partnership.runs += nbTotal;
      if (striker) {
        striker.runs += runs;
        striker.balls += 1;
        if (runs === 4) { striker.fours += 1; isFour = true; }
        if (runs === 6) { striker.sixes += 1; isSix = true; }
      }
      if (bowler) {
        bowler.runs += nbTotal;
        bowler.noBalls += rules.noBallRuns;
        if (isLegalBall) bowler.balls += 1;
      }
      chipLabel = runs > 0 ? 'NB+' + runs : 'NB';
      commentaryText =
        (bowler ? bowler.name : 'Bowler') + ' bowls a No Ball (+' + nbTotal + ')';
    } else if (type === 'bye' || type === 'legBye') {
      isLegalBall = true;
      runsCompletedForStrike = runs;
      bowlerRunsThisBall = 0;
      ballTotalRuns = runs;
      ballExtras = runs;
      inn.runs += runs;
      if (type === 'bye') inn.extras.byes += runs;
      else inn.extras.legByes += runs;
      inn.partnership.runs += runs;
      inn.partnership.balls += 1;
      if (striker) striker.balls += 1;
      if (bowler) {
        bowler.balls += 1;
        bowler.consecutiveWicketBalls = 0;
      }
      chipLabel = (type === 'bye' ? 'B' : 'LB') + runs;
      commentaryText =
        (type === 'bye' ? 'Bye' : 'Leg Bye') + ', ' + runs + ' run' + (runs === 1 ? '' : 's');
    } else if (type === 'penalty') {
      isLegalBall = false;
      ballTotalRuns = runs;
      ballExtras = runs;
      inn.runs += runs;
      inn.extras.penalty += runs;
      chipLabel = 'P+' + runs;
      commentaryText = 'Penalty runs awarded: +' + runs;
    } else if (type === 'retire') {
      isLegalBall = false;
      var retireSide = ev.dismissedSide === 'nonStriker' ? 'nonStriker' : 'striker';
      var retiringName = inn[retireSide];
      var retiringBatter = ensureBatter(inn, retiringName);
      if (retiringBatter) {
        retiringBatter.retired = true;
        retiringBatter.dismissalText = 'retired hurt';
      }
      inn.partnerships.push(clone(inn.partnership));
      if (ev.incomingBatter) {
        ensureBatter(inn, ev.incomingBatter);
        inn[retireSide] = ev.incomingBatter;
        inn.partnership = { batter1: inn.striker, batter2: inn.nonStriker, runs: 0, balls: 0 };
      } else {
        inn[retireSide] = '';
        inn.needsNextBatter = true;
      }
      chipLabel = 'RET';
      commentaryText = retiringName + ' retired';
    } else if (type === 'wicket') {
      var dType = ev.dismissalType || 'Bowled';
      var dSide =
        (dType === 'Run Out' || dType === 'Retired Out') && ev.dismissedSide === 'nonStriker'
          ? 'nonStriker'
          : 'striker';

      isLegalBall = ev.isLegal !== undefined ? Boolean(ev.isLegal) : dType !== 'Retired Out';
      runsCompletedForStrike = runs;
      bowlerRunsThisBall = runs;
      ballTotalRuns = runs;
      ballWickets = 1;

      inn.runs += runs;
      inn.wickets += 1;
      inn.partnership.runs += runs;
      if (isLegalBall) {
        inn.partnership.balls += 1;
        if (striker) {
          striker.runs += runs;
          striker.balls += 1;
        }
        if (bowler) {
          bowler.balls += 1;
          bowler.runs += runs;
        }
      }

      var bowlerCredited =
        dType === 'Bowled' ||
        dType === 'Caught' ||
        dType === 'LBW' ||
        dType === 'Stumped' ||
        dType === 'Hit Wicket';

      if (bowler) {
        if (bowlerCredited) {
          bowler.wickets += 1;
          bowler.consecutiveWicketBalls = (bowler.consecutiveWicketBalls || 0) + 1;
          if (bowler.consecutiveWicketBalls >= 3) {
            isHatTrick = true;
          }
        } else {
          bowler.consecutiveWicketBalls = 0;
        }
      }

      var outName = inn[dSide];
      var outBatter = ensureBatter(inn, outName);
      var dismissalStr =
        dType === 'Bowled'
          ? 'b ' + (bowler ? bowler.name : '')
          : dType === 'Caught'
          ? 'c & b ' + (bowler ? bowler.name : '')
          : dType === 'LBW'
          ? 'lbw b ' + (bowler ? bowler.name : '')
          : dType === 'Stumped'
          ? 'st b ' + (bowler ? bowler.name : '')
          : dType === 'Hit Wicket'
          ? 'hit wkt b ' + (bowler ? bowler.name : '')
          : dType;

      if (outBatter) {
        outBatter.out = true;
        outBatter.dismissalText = dismissalStr;
      }

      inn.fallOfWickets.push({
        wicketNumber: inn.wickets,
        score: inn.runs,
        over: formatOvers(inn.legalBalls + (isLegalBall ? 1 : 0), bpo),
        batterName: outName,
        dismissalText: dismissalStr,
      });

      inn.partnerships.push(clone(inn.partnership));

      if (runsCompletedForStrike % 2 === 1) {
        rotateStrike(inn);
      }

      if (inn.wickets < state.maxWickets) {
        if (ev.incomingBatter) {
          ensureBatter(inn, ev.incomingBatter);
          if (inn.striker === outName) inn.striker = ev.incomingBatter;
          else if (inn.nonStriker === outName) inn.nonStriker = ev.incomingBatter;
          inn.needsNextBatter = false;
        } else {
          if (inn.striker === outName) inn.striker = '';
          else if (inn.nonStriker === outName) inn.nonStriker = '';
          inn.needsNextBatter = true;
        }
      } else {
        if (inn.striker === outName) inn.striker = '';
        else if (inn.nonStriker === outName) inn.nonStriker = '';
        inn.needsNextBatter = false;
      }

      inn.partnership = {
        batter1: inn.striker,
        batter2: inn.nonStriker,
        runs: 0,
        balls: 0,
      };

      chipLabel = runs > 0 ? 'W+' + runs : 'W';
      commentaryText = 'WICKET! ' + outName + ' (' + dismissalStr + ')';
    }

    inn.currentOverRuns = (inn.currentOverRuns || 0) + ballTotalRuns;
    inn.currentOverWickets = (inn.currentOverWickets || 0) + ballWickets;
    inn.currentOverExtras = (inn.currentOverExtras || 0) + ballExtras;

    if (isLegalBall) {
      inn.legalBalls += 1;
      inn.currentOverLegalBalls += 1;
      inn.currentOverBowlerRuns += bowlerRunsThisBall;
    } else if (type === 'wide' || type === 'noBall') {
      inn.currentOverBowlerRuns += bowlerRunsThisBall;
    }

    var deliveryObj = {
      ballNumberInOver: inn.currentOverDeliveries.length + 1,
      overBall: formatOvers(inn.legalBalls, bpo),
      label: chipLabel,
      type: type,
      runs: ballTotalRuns,
      isLegal: isLegalBall,
      striker: strikerBefore,
      nonStriker: nonStrikerBefore,
      bowler: bowlerBefore,
      text: commentaryText,
    };
    inn.currentOverDeliveries.push(deliveryObj);
    inn.deliveries.push(deliveryObj);

    if (type !== 'wicket' && runsCompletedForStrike % 2 === 1) {
      rotateStrike(inn);
    }

    var overCompleted = isLegalBall && inn.legalBalls > 0 && inn.legalBalls % bpo === 0;
    var isMaiden = false;
    if (overCompleted) {
      if (bowler && inn.currentOverBowlerRuns === 0 && inn.currentOverLegalBalls === bpo) {
        bowler.maidens += 1;
        isMaiden = true;
      }
      inn.overSummaries.push({
        overNumber: Math.floor(inn.legalBalls / bpo),
        runs: inn.currentOverRuns,
        wickets: inn.currentOverWickets,
        extras: inn.currentOverExtras,
        totalScore: inn.runs,
        totalWickets: inn.wickets,
        bowlerName: bowler ? bowler.name : '',
        isMaiden: isMaiden,
        balls: clone(inn.currentOverDeliveries),
      });
      inn.currentOverDeliveries = [];
      inn.currentOverLegalBalls = 0;
      inn.currentOverBowlerRuns = 0;
      inn.currentOverRuns = 0;
      inn.currentOverWickets = 0;
      inn.currentOverExtras = 0;
      rotateStrike(inn);
      inn.needsNewBowler = true;
    } else {
      inn.needsNewBowler = false;
    }

    inn.recentBalls.push(chipLabel);
    if (inn.recentBalls.length > 18) {
      inn.recentBalls.shift();
    }

    inn.commentary.unshift({
      over: overDisplayBefore,
      ballLabel: chipLabel,
      text: commentaryText,
      score: inn.runs + '/' + inn.wickets,
    });
    if (inn.commentary.length > 200) {
      inn.commentary.pop();
    }

    checkMatchOrInningsCompletion(state);

    state.deliverySeq = (state.deliverySeq || 0) + 1;
    state.lastEvent = {
      seq: state.deliverySeq,
      over: formatOvers(inn.legalBalls, bpo),
      ballLabel: chipLabel,
      type: type,
      runs: runs,
      totalRunsOnBall: ballTotalRuns,
      isWicket: type === 'wicket',
      dismissalType: ev.dismissalType || '',
      isFour: isFour,
      isSix: isSix,
      isMaiden: isMaiden,
      isHatTrick: isHatTrick,
      overCompleted: overCompleted,
      inningsCompleted: state.status === 'INNINGS BREAK',
      matchCompleted: state.status === 'COMPLETED',
      winnerTeam: state.winnerTeam || '',
      resultText: state.resultText || '',
      batterName: strikerBefore,
      bowlerName: bowlerBefore,
      scoreText: inn.runs + '/' + inn.wickets,
      timestamp: Date.now(),
    };

    return state;
  }

  function undoLastBall(prevState) {
    if (!prevState || !Array.isArray(prevState.history) || prevState.history.length === 0) {
      return prevState;
    }
    var historyCopy = prevState.history.slice();
    var restored = historyCopy.pop();
    restored.history = historyCopy;
    return restored;
  }

  function changeBowler(prevState, newBowlerName) {
    if (!prevState || !newBowlerName) return prevState;
    var state = clone(prevState);
    var inn = state.innings[state.currentInningsIndex];
    ensureBowler(inn, newBowlerName);
    inn.currentBowler = newBowlerName;
    inn.needsNewBowler = false;
    return state;
  }

  function swapStrikeManual(prevState) {
    if (!prevState) return prevState;
    var state = clone(prevState);
    var inn = state.innings[state.currentInningsIndex];
    rotateStrike(inn);
    return state;
  }

  function endOverManually(prevState) {
    if (!prevState || prevState.status !== 'LIVE') return prevState;
    var state = clone(prevState);
    pushSnapshot(state);
    var bpo = getBallsPerOver(state);
    var inn = state.innings[state.currentInningsIndex];
    var overNum = Math.floor(inn.legalBalls / bpo) + 1;
    if (inn.currentOverDeliveries && inn.currentOverDeliveries.length > 0) {
      inn.overSummaries.push({
        overNumber: overNum,
        runs: inn.currentOverRuns || 0,
        wickets: inn.currentOverWickets || 0,
        extras: inn.currentOverExtras || 0,
        totalScore: inn.runs,
        totalWickets: inn.wickets,
        bowlerName: inn.currentBowler || '',
        isMaiden: false,
        balls: clone(inn.currentOverDeliveries),
      });
    }
    inn.currentOverDeliveries = [];
    inn.currentOverLegalBalls = 0;
    inn.currentOverBowlerRuns = 0;
    inn.currentOverRuns = 0;
    inn.currentOverWickets = 0;
    inn.currentOverExtras = 0;
    rotateStrike(inn);
    inn.needsNewBowler = true;
    return state;
  }

  function endInningsManually(prevState) {
    if (!prevState || prevState.status !== 'LIVE') return prevState;
    var state = clone(prevState);
    pushSnapshot(state);
    var inn = state.innings[state.currentInningsIndex];
    inn.completed = true;
    inn.needsNextBatter = false;
    inn.needsNewBowler = false;

    if (state.currentInningsIndex === 0) {
      state.target = inn.runs + 1;
      state.status = 'INNINGS BREAK';
    } else {
      state.status = 'COMPLETED';
      var firstRuns = state.innings[0].runs;
      if (inn.runs === firstRuns) {
        state.winnerTeam = 'Match Tied';
        state.resultText = 'Match Tied';
      } else if (inn.runs > firstRuns) {
        var wkLeft = Math.max(0, state.maxWickets - inn.wickets);
        state.winnerTeam = inn.battingTeam;
        state.resultText = inn.battingTeam + ' won by ' + wkLeft + ' wicket' + (wkLeft === 1 ? '' : 's');
      } else {
        var margin = firstRuns - inn.runs;
        state.winnerTeam = inn.bowlingTeam;
        state.resultText = inn.bowlingTeam + ' won by ' + margin + ' run' + (margin === 1 ? '' : 's');
      }
    }
    return state;
  }

  function startSecondInnings(prevState, strikerName, nonStrikerName, bowlerName) {
    if (!prevState || prevState.currentInningsIndex !== 0) return prevState;
    var state = clone(prevState);
    var firstInn = state.innings[0];
    state.target = firstInn.runs + 1;
    state.currentInningsIndex = 1;
    state.status = 'LIVE';
    state.innings.push(
      createInnings(
        firstInn.bowlingTeam,
        firstInn.battingTeam,
        strikerName || '',
        nonStrikerName || '',
        bowlerName || ''
      )
    );
    return state;
  }

  function getLiveSummary(state) {
    if (!state || !state.innings || !state.innings[state.currentInningsIndex]) return null;
    var bpo = getBallsPerOver(state);
    var inn = state.innings[state.currentInningsIndex];
    var totalBalls = state.oversLimit * bpo;
    var ballsRemaining = Math.max(0, totalBalls - inn.legalBalls);
    var wicketsRemaining = Math.max(0, state.maxWickets - inn.wickets);
    var runsRequired =
      state.currentInningsIndex === 1 && state.target != null
        ? Math.max(0, state.target - inn.runs)
        : null;
    var totalExtras =
      inn.extras.wides +
      inn.extras.noBalls +
      inn.extras.byes +
      inn.extras.legByes +
      inn.extras.penalty;

    return {
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      runs: inn.runs,
      wickets: inn.wickets,
      legalBalls: inn.legalBalls,
      ballsPerOver: bpo,
      oversText: formatOvers(inn.legalBalls, bpo),
      oversLimit: state.oversLimit,
      crr: calcCRR(inn.runs, inn.legalBalls, bpo),
      target: state.target,
      runsRequired: runsRequired,
      ballsRemaining: ballsRemaining,
      rrr: runsRequired != null && state.status !== 'COMPLETED' ? calcRRR(runsRequired, ballsRemaining, bpo) : 'N/A',
      targetReached: state.currentInningsIndex === 1 && state.target != null && inn.runs >= state.target,
      projectedScore: calcProjectedScore(inn.runs, inn.legalBalls, totalBalls),
      wicketsRemaining: wicketsRemaining,
      totalExtras: totalExtras,
      striker: inn.batters[inn.striker] || null,
      nonStriker: inn.batters[inn.nonStriker] || null,
      bowler: inn.bowlers[inn.currentBowler] || null,
      partnership: inn.partnership,
      recentBalls: inn.recentBalls.slice(-6),
      status: state.status,
      resultText: state.resultText,
    };
  }

  function getMatchSummary(state) {
    if (!state || !state.innings || state.innings.length === 0) return null;
    var bpo = getBallsPerOver(state);
    var inn1 = state.innings[0];
    var inn2 = state.innings[1] || null;

    var bestBatter = null;
    var bestBowler = null;

    state.innings.forEach(function (inn) {
      if (!inn) return;
      if (inn.batters) {
        Object.keys(inn.batters).forEach(function (k) {
          var b = inn.batters[k];
          if (
            !bestBatter ||
            b.runs > bestBatter.runs ||
            (b.runs === bestBatter.runs && b.balls < bestBatter.balls)
          ) {
            bestBatter = { name: b.name, team: inn.battingTeam, runs: b.runs, balls: b.balls };
          }
        });
      }
      if (inn.bowlers) {
        Object.keys(inn.bowlers).forEach(function (k) {
          var bw = inn.bowlers[k];
          if (
            !bestBowler ||
            bw.wickets > bestBowler.wickets ||
            (bw.wickets === bestBowler.wickets && bw.runs < bestBowler.runs)
          ) {
            bestBowler = {
              name: bw.name,
              team: inn.bowlingTeam,
              wickets: bw.wickets,
              runs: bw.runs,
              overs: formatOvers(bw.balls, bpo),
            };
          }
        });
      }
    });

    return {
      winnerTeam: state.winnerTeam || '',
      resultText: state.resultText || '',
      firstInningsScore: inn1 ? inn1.battingTeam + ': ' + inn1.runs + '/' + inn1.wickets + ' (' + formatOvers(inn1.legalBalls, bpo) + ' ov)' : '-',
      secondInningsScore: inn2 ? inn2.battingTeam + ': ' + inn2.runs + '/' + inn2.wickets + ' (' + formatOvers(inn2.legalBalls, bpo) + ' ov)' : '-',
      bestBatter: bestBatter,
      bestBowler: bestBowler,
      playerOfTheMatch: state.playerOfTheMatch || '',
    };
  }

  root.ScoreBoardEngine = {
    getBallsPerOver: getBallsPerOver,
    formatOvers: formatOvers,
    calcCRR: calcCRR,
    calcRRR: calcRRR,
    calcProjectedScore: calcProjectedScore,
    calcStrikeRate: calcStrikeRate,
    calcEconomy: calcEconomy,
    createInitialMatchState: createInitialMatchState,
    setOpeningPlayers: setOpeningPlayers,
    selectNextBatter: selectNextBatter,
    canScoreDelivery: canScoreDelivery,
    recordDelivery: recordDelivery,
    undoLastBall: undoLastBall,
    changeBowler: changeBowler,
    swapStrikeManual: swapStrikeManual,
    endOverManually: endOverManually,
    endInningsManually: endInningsManually,
    startSecondInnings: startSecondInnings,
    getLiveSummary: getLiveSummary,
    getMatchSummary: getMatchSummary,
  };
})(typeof window !== 'undefined' ? window : globalThis);
