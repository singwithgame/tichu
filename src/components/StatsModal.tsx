import { useState } from 'react';
import type { LocalStats } from '../engine/types';
import { ModalDialog } from './ModalDialog';

interface StatsModalProps {
  open: boolean;
  stats: LocalStats;
  onClose: () => void;
  onReset: () => void;
}

function formatRate(success: number, total: number): string {
  if (total === 0) return '-';
  return `${Math.round((success / total) * 100)}% (${success}/${total})`;
}

export function StatsModal({ open, stats, onClose, onReset }: StatsModalProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  const winRate =
    stats.matchesPlayed > 0
      ? `${Math.round((stats.matchesWon / stats.matchesPlayed) * 100)}%`
      : '-';

  const handleClose = () => {
    setConfirmingReset(false);
    onClose();
  };

  return (
    <ModalDialog
      open={open}
      title="오프라인 전적 통계"
      dismissible
      onClose={handleClose}
      maxWidth="sm"
    >
      <div className="stats-grid">
        <div className="stat-box stat-box--accent">
          <span className="stat-box__label">매치 승률</span>
          <strong className="stat-box__value">{winRate}</strong>
          <span className="stat-box__sub">
            {stats.matchesWon}승 {stats.matchesLost}패 (총 {stats.matchesPlayed}매치)
          </span>
        </div>

        <div className="stat-box">
          <span className="stat-box__label">최고 점수</span>
          <strong className="stat-box__value">{stats.highestScore.toLocaleString()}</strong>
          <span className="stat-box__sub">누적 {stats.roundsPlayed}라운드 플레이</span>
        </div>

        <div className="stat-box">
          <span className="stat-box__label">스몰 티츄 성공률</span>
          <strong className="stat-box__value">
            {formatRate(stats.smallTichuSucceeded, stats.smallTichuAttempted)}
          </strong>
        </div>

        <div className="stat-box">
          <span className="stat-box__label">라지 티츄 성공률</span>
          <strong className="stat-box__value">
            {formatRate(stats.grandTichuSucceeded, stats.grandTichuAttempted)}
          </strong>
        </div>

        <div className="stat-box">
          <span className="stat-box__label">우리 팀 원투 달성</span>
          <strong className="stat-box__value stat-box__value--our" data-testid="stat-onetwo-won">
            {stats.oneTwosAchieved}회
          </strong>
        </div>

        <div className="stat-box">
          <span className="stat-box__label">원투 당함</span>
          <strong className="stat-box__value stat-box__value--opp" data-testid="stat-onetwo-lost">
            {stats.oneTwosConceded}회
          </strong>
        </div>
      </div>

      <div className="dialog-footer dialog-footer--between">
        {!confirmingReset ? (
          <button
            type="button"
            className="btn btn--ghost-danger btn--sm"
            onClick={() => setConfirmingReset(true)}
            disabled={stats.matchesPlayed === 0 && stats.roundsPlayed === 0}
          >
            전적 초기화
          </button>
        ) : (
          <div className="confirm-inline">
            <span className="confirm-inline__text">정말 초기화할까요?</span>
            <button
              type="button"
              className="btn btn--danger btn--sm"
              onClick={() => {
                onReset();
                setConfirmingReset(false);
              }}
            >
              초기화
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setConfirmingReset(false)}
            >
              취소
            </button>
          </div>
        )}

        <button type="button" className="btn btn--secondary btn--sm" onClick={handleClose}>
          닫기
        </button>
      </div>
    </ModalDialog>
  );
}
