import { BarChart3, Play, RotateCcw, Sparkles, Volume2, VolumeX } from 'lucide-react';
import type { Difficulty, GameState, SeatDifficulties } from '../engine/types';

interface StartScreenProps {
  difficulties: SeatDifficulties;
  savedGame: GameState | null;
  soundEnabled: boolean;
  onChangeDifficulty: (seat: 1 | 2 | 3, diff: Difficulty) => void;
  onApplyPreset: (preset: SeatDifficulties) => void;
  onStartNewMatch: () => void;
  onResumeMatch: () => void;
  onToggleSound: () => void;
  onOpenStats: () => void;
}

const DIFF_OPTIONS: Array<{ value: Difficulty; label: string }> = [
  { value: 'beginner', label: '입문' },
  { value: 'normal', label: '보통' },
  { value: 'hard', label: '어려움' },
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
  difficulties,
  savedGame,
  soundEnabled,
  onChangeDifficulty,
  onApplyPreset,
  onStartNewMatch,
  onResumeMatch,
  onToggleSound,
  onOpenStats,
}: StartScreenProps) {
  const base = import.meta.env.BASE_URL;
  const hasActiveSavedMatch = savedGame !== null && savedGame.phase !== 'match_over';

  return (
    <main className="start-screen">
      <div className="start-shell">
        {/* 상단 미니 유틸 바 */}
        <header className="start-topbar">
          <span className="start-badge">100% 공식 룰 · 1000점 매치</span>
          <div className="start-topbar__actions">
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleSound}
              aria-label={soundEnabled ? '효과음 끄기' : '효과음 켜기'}
              title={soundEnabled ? '효과음 켜짐' : '효과음 꺼짐'}
            >
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--text"
              onClick={onOpenStats}
            >
              <BarChart3 size={17} />
              <span>전적</span>
            </button>
          </div>
        </header>

        {/* 히어로 영역 */}
        <section className="start-hero">
          <div className="start-hero__crest" aria-hidden="true">
            <img
              src={`${base}cards/card-back.webp`}
              alt=""
              className="start-hero__card-img"
            />
          </div>
          <div className="start-hero__copy">
            <h1 className="start-title">SOLO TICHU</h1>
            <p className="start-subtitle">
              광고 없이 · 오프라인으로 즐기는 나만의 티츄 테이블
            </p>
          </div>
        </section>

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

        {/* 좌석별 AI 난이도 설정 */}
        <section className="difficulty-panel" aria-label="좌석별 AI 난이도 설정">
          <div className="panel-heading">
            <h2>좌석별 AI 난이도</h2>
            <span className="panel-heading__note">모든 AI는 패를 훔쳐보지 않고 공정하게 판단합니다</span>
          </div>

          {/* 원클릭 프리셋 */}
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

          {/* 개별 좌석 다이얼 */}
          <div className="seat-config-list">
            {(
              [
                { seat: 2 as const, name: '파트너', role: '우리 팀' },
                { seat: 3 as const, name: '왼쪽 상대', role: '상대 팀' },
                { seat: 1 as const, name: '오른쪽 상대', role: '상대 팀' },
              ] as const
            ).map(({ seat, name, role }) => (
              <div key={seat} className="seat-config-row">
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
            ))}
          </div>
        </section>

        {/* 시작 CTA */}
        <div className="start-cta-wrap">
          <button
            type="button"
            className="btn btn--primary btn--lg btn--full"
            onClick={onStartNewMatch}
            data-testid="start-new-match-btn"
          >
            <Play size={18} />
            <span>새 1000점 매치 시작</span>
          </button>
        </div>
      </div>
    </main>
  );
}
