/**
 * ScoreBoard AI — Centralized LocalStorage Data Layer & Real Stats Calculators
 * Specifically for Local Pakistani Tape Ball Cricket (No external/international feeds).
 */
(function (root) {
  'use strict';

  var KEYS = {
    TEAMS: 'scoreboard_ai_teams',
    PLAYERS: 'scoreboard_ai_players',
    MATCHES: 'scoreboard_ai_matches',
    TOURNAMENTS: 'scoreboard_ai_tournaments',
    ACTIVE_MATCH: 'scoreboard_ai_active_match_id',
    SCORING_PREFIX: 'scoreboard_ai_scoring_',
  };

  function safeParse(raw, fallback) {
    if (!raw) return fallback;
    try {
      var parsed = JSON.parse(raw);
      return parsed == null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function safeSet(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function computeInitials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'TB';
    if (parts.length === 1) return parts[0].slice(0, 3).toUpperCase();
    return parts.map(function (p) { return p[0]; }).join('').slice(0, 3).toUpperCase();
  }

  function genId(prefix) {
    return prefix + '-' + Date.now() + '-' + Math.floor(100 + Math.random() * 900);
  }

  // ---------------- TEAMS ----------------
  function getTeams() {
    var list = safeParse(localStorage.getItem(KEYS.TEAMS), []);
    if (!Array.isArray(list)) return [];
    // Normalize legacy team objects if any
    return list.map(function (t) {
      return {
        id: t.id || genId('TEAM'),
        name: t.name || 'Unnamed Team',
        initials: t.initials || computeInitials(t.name),
        location: t.location || '',
        captain: t.captain || '',
        logoDataUrl: t.logoDataUrl || '',
        players: Array.isArray(t.players) ? t.players : [],
        createdAt: t.createdAt || new Date().toISOString(),
      };
    });
  }

  function saveTeams(teams) {
    return safeSet(KEYS.TEAMS, teams);
  }

  function upsertTeam(team) {
    var teams = getTeams();
    var normalizedName = String(team.name || '').trim().toLowerCase();
    var idx = -1;
    for (var i = 0; i < teams.length; i++) {
      if ((team.id && teams[i].id === team.id) || teams[i].name.trim().toLowerCase() === normalizedName) {
        idx = i;
        break;
      }
    }
    var record = {
      id: team.id || (idx >= 0 ? teams[idx].id : genId('TEAM')),
      name: String(team.name || '').trim(),
      initials: (team.initials || computeInitials(team.name)).toUpperCase(),
      location: String(team.location || '').trim(),
      captain: String(team.captain || '').trim(),
      logoDataUrl: team.logoDataUrl || (idx >= 0 ? teams[idx].logoDataUrl : ''),
      players: Array.isArray(team.players) ? team.players : (idx >= 0 ? teams[idx].players : []),
      createdAt: idx >= 0 ? teams[idx].createdAt : new Date().toISOString(),
    };
    if (idx >= 0) {
      teams[idx] = record;
    } else {
      teams.push(record);
    }
    saveTeams(teams);
    return record;
  }

  function deleteTeam(teamId) {
    var teams = getTeams().filter(function (t) { return t.id !== teamId; });
    saveTeams(teams);
    // Unassign players from deleted team
    var players = getPlayers().map(function (p) {
      if (p.teamId === teamId) {
        p.teamId = '';
        p.teamName = '';
      }
      return p;
    });
    savePlayers(players);
  }

  // ---------------- PLAYERS ----------------
  function getPlayers() {
    var list = safeParse(localStorage.getItem(KEYS.PLAYERS), []);
    return Array.isArray(list) ? list : [];
  }

  function savePlayers(players) {
    return safeSet(KEYS.PLAYERS, players);
  }

  function upsertPlayer(player) {
    var players = getPlayers();
    var idx = -1;
    for (var i = 0; i < players.length; i++) {
      if (player.id && players[i].id === player.id) {
        idx = i;
        break;
      }
    }
    var record = {
      id: player.id || genId('PLY'),
      name: String(player.name || '').trim(),
      teamId: player.teamId || '',
      teamName: player.teamName || '',
      role: player.role || 'All-Rounder',
      contact: String(player.contact || '').trim(),
      photoDataUrl: player.photoDataUrl || (idx >= 0 ? players[idx].photoDataUrl : ''),
      createdAt: idx >= 0 ? players[idx].createdAt : new Date().toISOString(),
    };
    if (idx >= 0) {
      players[idx] = record;
    } else {
      players.push(record);
    }
    savePlayers(players);

    // Sync player name into team.players if assigned to a team
    if (record.teamId) {
      var teams = getTeams();
      for (var t = 0; t < teams.length; t++) {
        if (teams[t].id === record.teamId) {
          var exists = teams[t].players.some(function (n) {
            return n.toLowerCase() === record.name.toLowerCase();
          });
          if (!exists) {
            teams[t].players.push(record.name);
            saveTeams(teams);
          }
          break;
        }
      }
    }
    return record;
  }

  function deletePlayer(playerId) {
    var players = getPlayers().filter(function (p) { return p.id !== playerId; });
    savePlayers(players);
  }

  // ---------------- MATCHES & SCORING ----------------
  function getMatches() {
    var list = safeParse(localStorage.getItem(KEYS.MATCHES), []);
    return Array.isArray(list) ? list : [];
  }

  function saveMatches(matches) {
    return safeSet(KEYS.MATCHES, matches);
  }

  function getMatchById(matchId) {
    var matches = getMatches();
    for (var i = 0; i < matches.length; i++) {
      if (matches[i].id === matchId) return matches[i];
    }
    return null;
  }

  function upsertMatch(match) {
    var matches = getMatches();
    var idx = -1;
    for (var i = 0; i < matches.length; i++) {
      if (matches[i].id === match.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      matches[idx] = match;
    } else {
      matches.unshift(match);
    }
    saveMatches(matches);
    return match;
  }

  function deleteMatch(matchId) {
    var matches = getMatches().filter(function (m) { return m.id !== matchId; });
    saveMatches(matches);
    try {
      localStorage.removeItem(KEYS.SCORING_PREFIX + matchId);
      if (getActiveMatchId() === matchId) {
        localStorage.removeItem(KEYS.ACTIVE_MATCH);
      }
    } catch (e) {}
  }

  function getScoringState(matchId) {
    return safeParse(localStorage.getItem(KEYS.SCORING_PREFIX + matchId), null);
  }

  function publishToLiveServer(matchId, scoringState) {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
    var match = getMatchById(matchId);
    if (!match) return;
    try {
      fetch('/api/matches/' + encodeURIComponent(matchId), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ match: match, scoring: scoringState }),
      }).catch(function () {});
    } catch (e) {}
  }

  function saveScoringState(matchId, scoringState) {
    safeSet(KEYS.SCORING_PREFIX + matchId, scoringState);
    // Notify other tabs on the same browser via BroadcastChannel
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        var ch = new BroadcastChannel('scoreboard_ai_live');
        ch.postMessage({ type: 'SCORE_UPDATE', matchId: matchId, timestamp: Date.now() });
        ch.close();
      } catch (e) {
        // Ignore if BroadcastChannel fails
      }
    }
    // Publish to local Wi-Fi server when running over http(s)
    publishToLiveServer(matchId, scoringState);
  }

  function setActiveMatchId(matchId) {
    try {
      localStorage.setItem(KEYS.ACTIVE_MATCH, matchId);
    } catch (e) {}
  }

  function getActiveMatchId() {
    try {
      return localStorage.getItem(KEYS.ACTIVE_MATCH) || '';
    } catch (e) {
      return '';
    }
  }

  // ---------------- TOURNAMENTS ----------------
  function getTournaments() {
    var list = safeParse(localStorage.getItem(KEYS.TOURNAMENTS), []);
    return Array.isArray(list) ? list : [];
  }

  function saveTournaments(list) {
    return safeSet(KEYS.TOURNAMENTS, list);
  }

  function upsertTournament(tournament) {
    var list = getTournaments();
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === tournament.id) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      list[idx] = tournament;
    } else {
      list.unshift(tournament);
    }
    saveTournaments(list);
    return tournament;
  }

  function deleteTournament(id) {
    var list = getTournaments().filter(function (t) { return t.id !== id; });
    saveTournaments(list);
  }

  // ---------------- REAL STATS CALCULATORS (FROM SAVED MATCH RECORDS ONLY) ----------------
  function computeTeamStats(teamName) {
    var matches = getMatches();
    var target = String(teamName || '').trim().toLowerCase();
    var total = 0;
    var won = 0;
    var lost = 0;

    matches.forEach(function (m) {
      var isA = m.teamA && m.teamA.name.toLowerCase() === target;
      var isB = m.teamB && m.teamB.name.toLowerCase() === target;
      if (!isA && !isB) return;

      var scoring = getScoringState(m.id);
      if (scoring && scoring.status === 'COMPLETED') {
        total++;
        if (scoring.winnerTeam && scoring.winnerTeam.toLowerCase() === target) {
          won++;
        } else if (scoring.winnerTeam && scoring.winnerTeam !== 'Match Tied') {
          lost++;
        }
      }
    });

    var winPct = total > 0 ? ((won / total) * 100).toFixed(1) + '%' : '0.0%';
    return { total: total, won: won, lost: lost, winPct: winPct };
  }

  function computePlayerStats(playerName, tournamentIdFilter) {
    var target = String(playerName || '').trim().toLowerCase();
    var matches = getMatches();
    var stats = {
      matches: 0,
      runs: 0,
      ballsFaced: 0,
      highestScore: 0,
      wickets: 0,
      ballsBowled: 0,
      runsConceded: 0,
      bestWickets: 0,
      bestRuns: 9999,
      potm: 0,
      strikeRate: '0.0',
      economy: '0.00',
      bestBowling: '-',
    };

    matches.forEach(function (m) {
      if (tournamentIdFilter && m.tournamentId !== tournamentIdFilter) return;
      var scoring = getScoringState(m.id);
      if (!scoring || !Array.isArray(scoring.innings)) return;

      var participated = false;
      scoring.innings.forEach(function (inn) {
        if (!inn) return;
        if (inn.batters && inn.batters[playerName]) {
          var b = inn.batters[playerName];
          participated = true;
          stats.runs += b.runs || 0;
          stats.ballsFaced += b.balls || 0;
          if ((b.runs || 0) > stats.highestScore) {
            stats.highestScore = b.runs || 0;
          }
        } else if (inn.batters) {
          Object.keys(inn.batters).forEach(function (k) {
            if (k.toLowerCase() === target) {
              var b2 = inn.batters[k];
              participated = true;
              stats.runs += b2.runs || 0;
              stats.ballsFaced += b2.balls || 0;
              if ((b2.runs || 0) > stats.highestScore) {
                stats.highestScore = b2.runs || 0;
              }
            }
          });
        }

        if (inn.bowlers) {
          Object.keys(inn.bowlers).forEach(function (k) {
            if (k.toLowerCase() === target) {
              var bw = inn.bowlers[k];
              participated = true;
              var w = bw.wickets || 0;
              var r = bw.runs || 0;
              stats.wickets += w;
              stats.ballsBowled += bw.balls || 0;
              stats.runsConceded += r;
              if (w > stats.bestWickets || (w === stats.bestWickets && r < stats.bestRuns)) {
                stats.bestWickets = w;
                stats.bestRuns = r;
              }
            }
          });
        }
      });

      if (participated) stats.matches++;
      if (scoring.playerOfTheMatch && scoring.playerOfTheMatch.toLowerCase() === target) {
        stats.potm++;
      }
    });

    if (stats.ballsFaced > 0) {
      stats.strikeRate = ((stats.runs / stats.ballsFaced) * 100).toFixed(1);
    }
    if (stats.ballsBowled > 0) {
      stats.economy = (stats.runsConceded / (stats.ballsBowled / 6)).toFixed(2);
    }
    if (stats.bestWickets > 0 || stats.ballsBowled > 0) {
      stats.bestBowling = stats.bestWickets + '/' + (stats.bestRuns === 9999 ? 0 : stats.bestRuns);
    }

    return stats;
  }

  /**
   * Computes Tournament Points Table & NRR from actual saved match records.
   * Per standard tournament rules: if a team is bowled out (all out),
   * overs faced for NRR is counted as the full scheduled overs for the innings.
   */
  function computeTournamentPointsTable(tournament) {
    var teams = getTeams();
    var regTeamIds = tournament.teamIds || [];
    var rowsMap = {};

    regTeamIds.forEach(function (tid) {
      var found = teams.filter(function (t) { return t.id === tid; })[0];
      var name = found ? found.name : tid;
      rowsMap[name.toLowerCase()] = {
        teamId: tid,
        teamName: name,
        initials: found ? found.initials : computeInitials(name),
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        nr: 0,
        points: 0,
        runsScored: 0,
        ballsFaced: 0,
        runsConceded: 0,
        ballsBowled: 0,
        nrr: 0,
      };
    });

    var ptsWin = Number(tournament.pointsWin != null ? tournament.pointsWin : 2);
    var ptsTie = Number(tournament.pointsTie != null ? tournament.pointsTie : 1);
    var ptsNR = Number(tournament.pointsNR != null ? tournament.pointsNR : 1);

    var matches = getMatches().filter(function (m) {
      return m.tournamentId === tournament.id;
    });

    matches.forEach(function (m) {
      var scoring = getScoringState(m.id);
      if (!scoring || scoring.status !== 'COMPLETED') return;

      var keyA = m.teamA.name.toLowerCase();
      var keyB = m.teamB.name.toLowerCase();
      if (!rowsMap[keyA] || !rowsMap[keyB]) return;

      rowsMap[keyA].played++;
      rowsMap[keyB].played++;

      if (scoring.winnerTeam === 'Match Tied') {
        rowsMap[keyA].tied++;
        rowsMap[keyB].tied++;
        rowsMap[keyA].points += ptsTie;
        rowsMap[keyB].points += ptsTie;
      } else if (scoring.winnerTeam === 'No Result') {
        rowsMap[keyA].nr++;
        rowsMap[keyB].nr++;
        rowsMap[keyA].points += ptsNR;
        rowsMap[keyB].points += ptsNR;
      } else if (scoring.winnerTeam && scoring.winnerTeam.toLowerCase() === keyA) {
        rowsMap[keyA].won++;
        rowsMap[keyA].points += ptsWin;
        rowsMap[keyB].lost++;
      } else if (scoring.winnerTeam && scoring.winnerTeam.toLowerCase() === keyB) {
        rowsMap[keyB].won++;
        rowsMap[keyB].points += ptsWin;
        rowsMap[keyA].lost++;
      }

      // Accumulate NRR runs and balls (all-out team uses full scheduled balls)
      var maxBalls = (Number(m.overs) || Number(tournament.oversPerMatch) || 10) * 6;
      var maxWickets = (Number(m.playersPerTeam) || 11) - 1;

      (scoring.innings || []).forEach(function (inn) {
        if (!inn) return;
        var batKey = inn.battingTeam.toLowerCase();
        var bowlKey = inn.bowlingTeam.toLowerCase();
        var isAllOut = inn.wickets >= maxWickets;
        var effBalls = isAllOut ? maxBalls : inn.legalBalls;

        if (rowsMap[batKey]) {
          rowsMap[batKey].runsScored += inn.runs;
          rowsMap[batKey].ballsFaced += effBalls;
        }
        if (rowsMap[bowlKey]) {
          rowsMap[bowlKey].runsConceded += inn.runs;
          rowsMap[bowlKey].ballsBowled += effBalls;
        }
      });
    });

    var rows = Object.keys(rowsMap).map(function (k) {
      var r = rowsMap[k];
      var oversFaced = r.ballsFaced / 6;
      var oversBowled = r.ballsBowled / 6;
      var forRate = oversFaced > 0 ? r.runsScored / oversFaced : 0;
      var againstRate = oversBowled > 0 ? r.runsConceded / oversBowled : 0;
      r.nrr = oversFaced > 0 && oversBowled > 0 ? forRate - againstRate : 0;
      r.oversFacedText = Math.floor(r.ballsFaced / 6) + '.' + (r.ballsFaced % 6);
      r.oversBowledText = Math.floor(r.ballsBowled / 6) + '.' + (r.ballsBowled % 6);
      return r;
    });

    rows.sort(function (a, b) {
      if (b.points !== a.points) return b.points - a.points;
      return b.nrr - a.nrr;
    });

    return rows;
  }

  root.ScoreBoardStorage = {
    KEYS: KEYS,
    computeInitials: computeInitials,
    genId: genId,
    getTeams: getTeams,
    saveTeams: saveTeams,
    upsertTeam: upsertTeam,
    deleteTeam: deleteTeam,
    getPlayers: getPlayers,
    savePlayers: savePlayers,
    upsertPlayer: upsertPlayer,
    deletePlayer: deletePlayer,
    getMatches: getMatches,
    saveMatches: saveMatches,
    getMatchById: getMatchById,
    upsertMatch: upsertMatch,
    deleteMatch: deleteMatch,
    getScoringState: getScoringState,
    saveScoringState: saveScoringState,
    setActiveMatchId: setActiveMatchId,
    getActiveMatchId: getActiveMatchId,
    getTournaments: getTournaments,
    saveTournaments: saveTournaments,
    upsertTournament: upsertTournament,
    deleteTournament: deleteTournament,
    computeTeamStats: computeTeamStats,
    computePlayerStats: computePlayerStats,
    computeTournamentPointsTable: computeTournamentPointsTable,
  };
})(typeof window !== 'undefined' ? window : globalThis);
