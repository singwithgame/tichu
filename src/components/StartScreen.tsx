import {
  BarChart3,
  BookOpen,
  ChevronDown,
  Download,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import type {
  Difficulty,
  GameState,
  PlayStyleSetting,
  SeatDifficulties,
  SeatPlayStyleSettings,
} from '../engine/types';
import { AI_DELAY_OPTIONS, CARD_THEME_OPTIONS, getCardAssetDir } from '../utils/storage';
import type { AiDelayOption, CardTheme, UserPreferences } from '../utils/storage';
import { SettingsFields } from './SettingsControls';

const GUIDE_URL = 'https://singwithgame.github.io/docs/tichu/tichu_guide';

interface StartScreenProps {
  prefs: UserPreferences;
  savedGame: GameState | null;
  isStandalone: boolean;
  onChangeDifficulty: (seat: 1 | 2 | 3, diff: Difficulty) => void;
  onApplyPreset: (preset: SeatDifficulties) => void;
  onChangePlayStyle: (seat: 1 | 2 | 3, style: PlayStyleSetting) => void;
  onApplyAllPlayStyles: (styles: SeatPlayStyleSettings) => void;
  onChangeAiDelay: (ms: AiDelayOption) => void;
  onChangeCardTheme: (theme: CardTheme) => void;
  onToggleTrickPoints: () => void;
  onToggleSound: () => void;
  onStartNewMatch: () => void;
  onResumeMatch: () => void;
  onOpenStats: () => void;
  onOpenInstall: () => void;
}

const DIFF_OPTIONS: Array<{ value: Difficulty; label: string }> = [
  { value: 'beginner', label: '입문' },
  { value: 'normal', label: '보통' },
  { value: 'hard', label: '어려움' },
];

const STYLE_OPTIONS: Array<{ value: PlayStyleSetting; label: string }> = [
  { value: 'random', label: '랜덤' },
  { value: 'aggressive', label: '공격' },
  { value: 'balanced', label: '균형' },
  { value: 'defensive', label: '수비' },
];

const PRESETS: Array<{ id: string; label: string; desc: string; config: SeatDifficulties }> = [
  {
    id: 'beginner',
    label: '전체 입문',
    desc: '부담 없는 연습',
    config: { 1: 'beginner', 2: 'beginner', 3: 'beginner' },
  },
  {
    id: 'normal',
    label: '전체 보통',
    desc: '균형 잡힌 정석',
    config: { 1: 'normal', 2: 'normal', 3: 'normal' },
  },
  {
    id: 'hard',
    label: '전체 어려움',
    desc: '치열한 고수전',
    config: { 1: 'hard', 2: 'hard', 3: 'hard' },
  },
  {
    id: 'challenge',
    label: '도전 모드',
    desc: '파트너 입문 · 상대 어려움',
    config: { 1: 'hard', 2: 'beginner', 3: 'hard' },
  },
];

function isSameConfig(a: SeatDifficulties, b: SeatDifficulties): boolean {
  return a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

export function StartScreen({
  prefs,
  savedGame,
  isStandalone,
  onChangeDifficulty,
  onApplyPreset,
  onChangePlayStyle,
  onApplyAllPlayStyles,
  onChangeAiDelay,
  onChangeCardTheme,
  onToggleTrickPoints,
  onToggleSound,
  onStartNewMatch,
  onResumeMatch,
  onOpenStats,
  onOpenInstall,
}: StartScreenProps) {
  const base = import.meta.env.BASE_URL;
  const cardDir = getCardAssetDir(prefs.cardTheme);
  const difficulties = prefs.defaultDifficulties;
  const playStyles = prefs.defaultPlayStyles;
  const allStylesRandom =
    playStyles[1] === 'random' && playStyles[2] === 'random' && playStyles[3] === 'random';
  const hasActiveSavedMatch = savedGame !== null && savedGame.phase !== 'match_over';
  const currentThemeLabel =
    CARD_THEME_OPTIONS.find((o) => o.value === prefs.cardTheme)?.label ?? '모던 미니멀';
  const currentDelayLabel =
    AI_DELAY_OPTIONS.find((o) => o.value === prefs.aiDelayMs)?.sec ?? '1.3초';

  return (
    <main className="start-screen">
      <div className="start-shell">
        {/* 상단 유틸 바 */}
        <header className="start-topbar">
          <div className="start-topbar__brand">
            <div className="start-hero__crest" aria-hidden="true">
              <img
                src={`${base}${cardDir}/card-back.webp`}
                alt=""
                className="start-hero__card-img"
              />
            </div>
            <div>
              <h1 className="start-title">Tichu Training</h1>
              <span className="start-subtitle" data-testid="app-version-home">
                1000점 매치 · <span className="version-tag">v{__APP_VERSION__}</span>
                <span className="version-hash">({__BUILD_HASH__})</span>
              </span>
            </div>
          </div>

          <div className="start-topbar__actions">
            {!isStandalone && (
              <button
                type="button"
                className="icon-btn icon-btn--text"
                onClick={onOpenInstall}
                data-testid="open-install-btn"
              >
                <Download size={16} />
                <span>설치 안내</span>
              </button>
            )}
            <button
              type="button"
              className="icon-btn icon-btn--text"
              onClick={onOpenStats}
            >
              <BarChart3 size={16} />
              <span>전적</span>
            </button>
            <a
              href={GUIDE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn icon-btn--text"
              data-testid="open-guide-link"
            >
              <BookOpen size={16} />
              <span>가이드</span>
            </a>
          </div>
        </header>

        {/* 진행 중 게임 이어하기 카드 */}
        {hasActiveSavedMatch && savedGame && (
          <section className="resume-card" aria-label="진행 중인 게임 이어하기">
            <div className="resume-card__info">
              <span className="resume-card__tag">진행 중인 매치</span>
              <strong className="resume-card__score">
                우리 {savedGame.scores.our} : {savedGame.scores.opp} 상대
              </strong>
              <span className="resume-card__meta">{savedGame.roundNumber}라운드 진행 중</span>
            </div>
            <button
              type="button"
              className="btn btn--primary"
              onClick={onResumeMatch}
            >
              <RotateCcw size={16} />
              <span>이어하기</span>
            </button>
          </section>
        )}

        {/* 좌석별 AI 난이도 & 성향 설정 */}
        <section className="difficulty-panel" aria-label="좌석별 AI 설정">
          <div className="panel-heading panel-heading--row">
            <h2>좌석별 AI 설정</h2>
            <button
              type="button"
              className={`style-random-pill ${allStylesRandom ? 'is-active' : ''}`}
              onClick={() =>
                onApplyAllPlayStyles(
                  allStylesRandom
                    ? { 1: 'balanced', 2: 'balanced', 3: 'balanced' }
                    : { 1: 'random', 2: 'random', 3: 'random' },
                )
              }
              aria-pressed={allStylesRandom}
              data-testid="style-all-random-btn"
            >
              <Shuffle size={13} />
              <span>성향 전체 랜덤</span>
            </button>
          </div>

          <div className="preset-grid">
            {PRESETS.map((preset) => {
              const active = isSameConfig(difficulties, preset.config);
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-btn ${active ? 'is-active' : ''}`}
                  onClick={() => onApplyPreset(preset.config)}
                  aria-pressed={active}
                >
                  <span className="preset-btn__label">
                    {preset.id === 'challenge' && <Sparkles size={13} />}
                    {preset.label}
                  </span>
                  <span className="preset-btn__desc">{preset.desc}</span>
                </button>
              );
            })}
          </div>

          <div className="seat-config-list">
            {(
              [
                { seat: 2 as const, name: '파트너', role: '우리 팀' },
                { seat: 3 as const, name: '왼쪽 상대', role: '상대 팀' },
                { seat: 1 as const, name: '오른쪽 상대', role: '상대 팀' },
              ] as const
            ).map(({ seat, name, role }) => (
              <div key={seat} className="seat-config-card">
                <div className="seat-config-row">
                  <div className="seat-config-row__meta">
                    <span className="seat-config-row__name">{name}</span>
                    <span
                      className={`seat-config-row__role ${
                        seat === 2 ? 'is-our' : 'is-opp'
                      }`}
                    >
                      {role}
                    </span>
                  </div>
                  <div className="seg-group" role="group" aria-label={`${name} 난이도`}>
                    {DIFF_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`seg-btn ${
                          difficulties[seat] === opt.value ? 'is-selected' : ''
                        }`}
                        onClick={() => onChangeDifficulty(seat, opt.value)}
                        aria-pressed={difficulties[seat] === opt.value}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="seat-config-subrow">
                  <span className="seat-config-subrow__label">성향</span>
                  <div className="seg-group seg-group--style" role="group" aria-label={`${name} 성향`}>
                    {STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        className={`seg-btn seg-btn--xs ${
                          playStyles[seat] === opt.value ? 'is-selected' : ''
                        }`}
                        onClick={() => onChangePlayStyle(seat, opt.value)}
                        aria-pressed={playStyles[seat] === opt.value}
                        data-testid={`seat-${seat}-style-${opt.value}`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 방 만들기 게임 설정 (기본 접힘 · 클릭 시 펼침) */}
        <details className="difficulty-panel settings-accordion" data-testid="start-settings-accordion">
          <summary className="settings-accordion__summary" data-testid="start-settings-toggle">
            <span className="settings-accordion__left">
              <SlidersHorizontal size={15} className="settings-accordion__icon" />
              <span className="settings-accordion__title">게임 설정</span>
            </span>
            <span className="settings-accordion__right">
              <span className="settings-accordion__preview">
                {currentThemeLabel} · {currentDelayLabel}
              </span>
              <ChevronDown size={16} className="settings-accordion__chevron" aria-hidden="true" />
            </span>
          </summary>
          <div className="settings-accordion__body">
            <SettingsFields
              prefs={prefs}
              onChangeAiDelay={onChangeAiDelay}
              onChangeCardTheme={onChangeCardTheme}
              onToggleTrickPoints={onToggleTrickPoints}
              onToggleSound={onToggleSound}
            />
          </div>
        </details>

        {/* 시작 CTA */}
        <div className="start-cta-wrap">
          <button
            type="button"
            className="btn btn--primary btn--lg btn--full"
            onClick={onStartNewMatch}
            data-testid="start-new-match-btn"
          >
            <Play size={18} />
            <span>새 매치 시작</span>
          </button>
        </div>
      </div>
    </main>
  );
}
