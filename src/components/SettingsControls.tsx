import { AI_DELAY_OPTIONS, CARD_THEME_OPTIONS } from '../utils/storage';
import type { AiDelayOption, CardTheme, UserPreferences } from '../utils/storage';
import { ModalDialog } from './ModalDialog';

interface SettingsFieldsProps {
  prefs: UserPreferences;
  onChangeAiDelay: (ms: AiDelayOption) => void;
  onChangeCardTheme: (theme: CardTheme) => void;
  onToggleTrickPoints: () => void;
  onToggleSound: () => void;
}

/**
 * 시작 화면(방 만들기)과 게임 중 설정 모달에서 공통으로 사용하는 게임 설정 UI
 */
export function SettingsFields({
  prefs,
  onChangeAiDelay,
  onChangeCardTheme,
  onToggleTrickPoints,
  onToggleSound,
}: SettingsFieldsProps) {
  return (
    <div className="settings-fields">
      {/* 카드 일러스트 테마 선택 (기본: 모던 미니멀 / 추가: 클래식 일러스트) */}
      <div className="setting-row setting-row--stack">
        <div className="setting-row__info">
          <span className="setting-row__label">카드 테마</span>
          <span className="setting-row__desc">덱 일러스트와 카드 뒷면 디자인 선택</span>
        </div>
        <div className="seg-group seg-group--2" role="group" aria-label="카드 테마">
          {CARD_THEME_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`seg-btn ${prefs.cardTheme === opt.value ? 'is-selected' : ''}`}
              onClick={() => onChangeCardTheme(opt.value)}
              aria-pressed={prefs.cardTheme === opt.value}
              data-testid={`card-theme-${opt.value}`}
            >
              <span className="seg-btn__main">{opt.label}</span>
              <span className="seg-btn__sub">{opt.desc}</span>
            </button>
          ))}
        </div>
      </div>

      {/* AI 행동 대기 시간 */}
      <div className="setting-row setting-row--stack">
        <div className="setting-row__info">
          <span className="setting-row__label">트릭 진행 대기 시간</span>
          <span className="setting-row__desc">상대·파트너가 카드를 낸 뒤 다음 차례까지 머무는 시간</span>
        </div>
        <div className="seg-group seg-group--4" role="group" aria-label="트릭 진행 대기 시간">
          {AI_DELAY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`seg-btn ${prefs.aiDelayMs === opt.value ? 'is-selected' : ''}`}
              onClick={() => onChangeAiDelay(opt.value)}
              aria-pressed={prefs.aiDelayMs === opt.value}
              data-testid={`ai-delay-${opt.value}`}
            >
              <span className="seg-btn__main">{opt.label}</span>
              <span className="seg-btn__sub">{opt.sec}</span>
            </button>
          ))}
        </div>
      </div>

      {/* 트릭 점수 표시 온오프 */}
      <div className="setting-row">
        <div className="setting-row__info">
          <span className="setting-row__label">트릭 점수 표시</span>
          <span className="setting-row__desc">바닥에 쌓인 카드의 현재 점수를 실시간 표시</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.showTrickPoints}
          className={`toggle-switch ${prefs.showTrickPoints ? 'is-on' : ''}`}
          onClick={onToggleTrickPoints}
          data-testid="toggle-trick-points"
        >
          <span className="toggle-switch__thumb" />
        </button>
      </div>

      {/* 효과음 온오프 */}
      <div className="setting-row">
        <div className="setting-row__info">
          <span className="setting-row__label">효과음</span>
          <span className="setting-row__desc">카드 내기·티츄·폭탄 알림 소리</span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.soundEnabled}
          className={`toggle-switch ${prefs.soundEnabled ? 'is-on' : ''}`}
          onClick={onToggleSound}
          data-testid="toggle-sound"
        >
          <span className="toggle-switch__thumb" />
        </button>
      </div>
    </div>
  );
}

interface SettingsModalProps extends SettingsFieldsProps {
  open: boolean;
  onClose: () => void;
}

/** 게임 도중 상단 톱니바퀴 버튼으로 여는 설정 모달 */
export function SettingsModal({
  open,
  onClose,
  prefs,
  onChangeAiDelay,
  onChangeCardTheme,
  onToggleTrickPoints,
  onToggleSound,
}: SettingsModalProps) {
  return (
    <ModalDialog
      open={open}
      title="게임 설정"
      dismissible
      onClose={onClose}
      maxWidth="sm"
    >
      <SettingsFields
        prefs={prefs}
        onChangeAiDelay={onChangeAiDelay}
        onChangeCardTheme={onChangeCardTheme}
        onToggleTrickPoints={onToggleTrickPoints}
        onToggleSound={onToggleSound}
      />
      <div className="dialog-footer dialog-footer--between">
        <span className="settings-version" data-testid="app-version-settings">
          Tichu Training v{__APP_VERSION__} ({__BUILD_HASH__})
        </span>
        <button type="button" className="btn btn--primary btn--sm" onClick={onClose}>
          완료
        </button>
      </div>
    </ModalDialog>
  );
}
