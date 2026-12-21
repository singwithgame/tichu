import { useCallback, useEffect, useState } from 'react';
import { GameTable } from './components/GameTable';
import { StartScreen } from './components/StartScreen';
import { StatsModal } from './components/StatsModal';
import { createMatch } from './engine/game';
import type { Difficulty, GameState, LocalStats, SeatDifficulties } from './engine/types';
import { soundEngine } from './utils/sound';
import {
  clearSavedGameState,
  loadPreferences,
  loadSavedGameState,
  loadStats,
  recordMatchIntoStats,
  resetStats,
  saveGameState,
  savePreferences,
} from './utils/storage';

export function App() {
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [stats, setStats] = useState<LocalStats>(() => loadStats());
  const [savedGame, setSavedGame] = useState<GameState | null>(() => loadSavedGameState());
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);

  // 효과음 설정 동기화
  useEffect(() => {
    soundEngine.setEnabled(prefs.soundEnabled);
    savePreferences(prefs);
  }, [prefs]);

  // 진행 중인 게임 자동 저장 & 매치 종료 시 로컬 전적 기록
  const handleGameStateChange = useCallback((nextState: GameState) => {
    if (nextState.phase === 'match_over' && !nextState.statsRecorded) {
      const updatedStats = recordMatchIntoStats(nextState);
      setStats(updatedStats);
      const marked: GameState = { ...nextState, statsRecorded: true };
      setActiveGame(marked);
      clearSavedGameState();
      setSavedGame(null);
      return;
    }

    setActiveGame(nextState);
    if (nextState.phase !== 'match_over') {
      saveGameState(nextState);
      setSavedGame(nextState);
    }
  }, []);

  const handleChangeDifficulty = (seat: 1 | 2 | 3, diff: Difficulty) => {
    setPrefs((prev) => ({
      ...prev,
      defaultDifficulties: {
        ...prev.defaultDifficulties,
        [seat]: diff,
      },
    }));
  };

  const handleApplyPreset = (preset: SeatDifficulties) => {
    setPrefs((prev) => ({
      ...prev,
      defaultDifficulties: { ...preset },
    }));
  };

  const handleStartNewMatch = () => {
    soundEngine.playSelect();
    const fresh = createMatch(prefs.defaultDifficulties);
    saveGameState(fresh);
    setSavedGame(fresh);
    setActiveGame(fresh);
  };

  const handleResumeMatch = () => {
    if (!savedGame) return;
    soundEngine.playSelect();
    setActiveGame(savedGame);
  };

  const handleReturnHome = () => {
    if (activeGame && activeGame.phase !== 'match_over') {
      saveGameState(activeGame);
      setSavedGame(activeGame);
    }
    setActiveGame(null);
  };

  const handleToggleSound = () => {
    setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  };

  const handleResetStats = () => {
    const fresh = resetStats();
    setStats(fresh);
  };

  return (
    <>
      {activeGame === null ? (
        <StartScreen
          difficulties={prefs.defaultDifficulties}
          savedGame={savedGame}
          soundEnabled={prefs.soundEnabled}
          onChangeDifficulty={handleChangeDifficulty}
          onApplyPreset={handleApplyPreset}
          onStartNewMatch={handleStartNewMatch}
          onResumeMatch={handleResumeMatch}
          onToggleSound={handleToggleSound}
          onOpenStats={() => setStatsOpen(true)}
        />
      ) : (
        <GameTable
          game={activeGame}
          soundEnabled={prefs.soundEnabled}
          onUpdateGame={handleGameStateChange}
          onStartNewMatch={handleStartNewMatch}
          onReturnHome={handleReturnHome}
          onToggleSound={handleToggleSound}
          onOpenStats={() => setStatsOpen(true)}
        />
      )}

      <StatsModal
        open={statsOpen}
        stats={stats}
        onClose={() => setStatsOpen(false)}
        onReset={handleResetStats}
      />
    </>
  );
}
