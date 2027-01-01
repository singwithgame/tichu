import { useCallback, useEffect, useState } from 'react';
import { GameTable } from './components/GameTable';
import { InstallModal } from './components/InstallModal';
import type { BeforeInstallPromptEvent } from './components/InstallModal';
import { SettingsModal } from './components/SettingsControls';
import { StartScreen } from './components/StartScreen';
import { StatsModal } from './components/StatsModal';
import { createMatch } from './engine/game';
import type {
  Difficulty,
  GameState,
  LocalStats,
  PlayStyleSetting,
  SeatDifficulties,
  SeatPlayStyleSettings,
} from './engine/types';
import { soundEngine } from './utils/sound';
import {
  clearSavedGameState,
  loadPreferences,
  loadSavedGameState,
  loadStats,
  recordCompletedRoundsBehavior,
  recordMatchIntoStats,
  resetStats,
  saveGameState,
  savePreferences,
} from './utils/storage';
import type { AiDelayOption, CardTheme } from './utils/storage';

export function App() {
  const [prefs, setPrefs] = useState(() => loadPreferences());
  const [stats, setStats] = useState<LocalStats>(() => loadStats());
  const [savedGame, setSavedGame] = useState<GameState | null>(() => loadSavedGameState());
  const [activeGame, setActiveGame] = useState<GameState | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [deferredInstallPrompt, setDeferredInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);

  // PWA 설치 프롬프트 및 이미 설치된 상태 감지
  useEffect(() => {
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsStandalone(true);
      setDeferredInstallPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // 효과음 및 사용자 설정 동기화
  useEffect(() => {
    soundEngine.setEnabled(prefs.soundEnabled);
    savePreferences(prefs);
  }, [prefs]);

  // 진행 중인 게임 자동 저장, 완료 라운드 성향 행동 누적 & 매치 종료 시 로컬 전적 기록
  const handleGameStateChange = useCallback((nextState: GameState) => {
    let workingState = nextState;

    // 라운드가 새로 완료되었으면 매치 종료 전이라도 성향 분석용 행동 통계를 1회만 즉시 반영
    const recordedRounds = workingState.behaviorRecordedRounds ?? 0;
    if (workingState.roundHistory.length > recordedRounds) {
      const { stats: behaviorStats, recordedRounds: nextRecordedRounds } =
        recordCompletedRoundsBehavior(workingState);
      setStats(behaviorStats);
      workingState = {
        ...workingState,
        behaviorRecordedRounds: nextRecordedRounds,
      };
    }

    if (workingState.phase === 'match_over' && !workingState.statsRecorded) {
      const updatedStats = recordMatchIntoStats(workingState);
      setStats(updatedStats);
      const marked: GameState = { ...workingState, statsRecorded: true };
      setActiveGame(marked);
      clearSavedGameState();
      setSavedGame(null);
      return;
    }

    setActiveGame(workingState);
    if (workingState.phase !== 'match_over') {
      saveGameState(workingState);
      setSavedGame(workingState);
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

  const handleChangePlayStyle = (seat: 1 | 2 | 3, style: PlayStyleSetting) => {
    setPrefs((prev) => ({
      ...prev,
      defaultPlayStyles: {
        ...prev.defaultPlayStyles,
        [seat]: style,
      },
    }));
  };

  const handleApplyAllPlayStyles = (styles: SeatPlayStyleSettings) => {
    setPrefs((prev) => ({
      ...prev,
      defaultPlayStyles: { ...styles },
    }));
  };

  const handleChangeAiDelay = (ms: AiDelayOption) => {
    setPrefs((prev) => ({ ...prev, aiDelayMs: ms }));
  };

  const handleChangeCardTheme = (theme: CardTheme) => {
    setPrefs((prev) => ({ ...prev, cardTheme: theme }));
  };

  const handleToggleTrickPoints = () => {
    setPrefs((prev) => ({ ...prev, showTrickPoints: !prev.showTrickPoints }));
  };

  const handleToggleSound = () => {
    setPrefs((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }));
  };

  const handleDirectInstall = async () => {
    if (!deferredInstallPrompt) return;
    await deferredInstallPrompt.prompt();
    const result = await deferredInstallPrompt.userChoice;
    if (result.outcome === 'accepted') {
      setDeferredInstallPrompt(null);
      setInstallOpen(false);
    }
  };

  const handleStartNewMatch = () => {
    soundEngine.playSelect();
    const fresh = createMatch(
      prefs.defaultDifficulties,
      undefined,
      prefs.defaultPlayStyles,
    );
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

  const handleResetStats = () => {
    const fresh = resetStats();
    setStats(fresh);
  };

  return (
    <>
      {activeGame === null ? (
        <StartScreen
          prefs={prefs}
          savedGame={savedGame}
          isStandalone={isStandalone}
          onChangeDifficulty={handleChangeDifficulty}
          onApplyPreset={handleApplyPreset}
          onChangePlayStyle={handleChangePlayStyle}
          onApplyAllPlayStyles={handleApplyAllPlayStyles}
          onChangeAiDelay={handleChangeAiDelay}
          onChangeCardTheme={handleChangeCardTheme}
          onToggleTrickPoints={handleToggleTrickPoints}
          onToggleSound={handleToggleSound}
          onStartNewMatch={handleStartNewMatch}
          onResumeMatch={handleResumeMatch}
          onOpenStats={() => setStatsOpen(true)}
          onOpenInstall={() => setInstallOpen(true)}
        />
      ) : (
        <GameTable
          game={activeGame}
          prefs={prefs}
          onUpdateGame={handleGameStateChange}
          onStartNewMatch={handleStartNewMatch}
          onReturnHome={handleReturnHome}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenStats={() => setStatsOpen(true)}
        />
      )}

      <SettingsModal
        open={settingsOpen}
        prefs={prefs}
        onChangeAiDelay={handleChangeAiDelay}
        onChangeCardTheme={handleChangeCardTheme}
        onToggleTrickPoints={handleToggleTrickPoints}
        onToggleSound={handleToggleSound}
        onClose={() => setSettingsOpen(false)}
      />

      <InstallModal
        open={installOpen}
        isStandalone={isStandalone}
        canDirectInstall={deferredInstallPrompt !== null}
        onDirectInstall={handleDirectInstall}
        onClose={() => setInstallOpen(false)}
      />

      <StatsModal
        open={statsOpen}
        stats={stats}
        onClose={() => setStatsOpen(false)}
        onReset={handleResetStats}
      />
    </>
  );
}
