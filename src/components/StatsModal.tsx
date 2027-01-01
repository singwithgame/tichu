import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { analyzePlayerPlaystyle } from '../engine/playstyleAnalysis';
import type { LocalStats } from '../engine/types';
import { formatStatsForShare } from '../utils/storage';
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

const RANK_META = [
  { rank: 1 as const, label: '1등', tone: 'is-1st' },
  { rank: 2 as const, label: '2등', tone: 'is-2nd' },
  { rank: 3 as const, label: '3등', tone: 'is-3rd' },
  { rank: 4 as const, label: '4등', tone: 'is-4th' },
] as const;

export function StatsModal({ open, stats, onClose, onReset }: StatsModalProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [copied, setCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const winRate =
    stats.matchesPlayed > 0
      ? `${Math.round((stats.matchesWon / stats.matchesPlayed) * 100)}%`
      : '-';

  const avgRoundsPerMatch =
    stats.matchesPlayed > 0
      ? `매치당 평균 ${(stats.roundsPlayed / stats.matchesPlayed).toFixed(1)}라운드`
      : '완료된 매치 기준';

  const ranks = stats.finishRankCounts ?? { 1: 0, 2: 0, 3: 0, 4: 0 };
  const totalRanked = ranks[1] + ranks[2] + ranks[3] + ranks[4];
  const unrankedOneTwoLoss = Math.max(0, stats.roundsPlayed - totalRanked);
  const playstyle = analyzePlayerPlaystyle(stats.behavior);
  const playstyleProgressPct = Math.min(
    100,
    Math.round((playstyle.roundsTracked / playstyle.minRounds) * 100),
  );

  const handleClose = () => {
    setConfirmingReset(false);
    setCopied(false);
    onClose();
  };

  /** 메신저 붙여넣기용 텍스트를 클립보드에 복사 (모바일/비보안 환경 폴백 포함) */
  const handleCopyStats = async () => {
    const text = formatStatsForShare(stats);
    let ok = false;

    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch {
        ok = false;
      }
    }

    if (!ok) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.pointerEvents = 'none';
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    if (ok) {
      setCopied(true);
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false);
      }, 2200);
    }
  };

  return (
    <ModalDialog
      open={open}
      title="오프라인 전적 통계"
      dismissible
      onClose={handleClose}
      maxWidth="md"
    >
      <div className="stats-grid">
        <div className="stat-box stat-box--accent">
          <span className="stat-box__label">매치 승률</span>
          <strong className="stat-box__value">{winRate}</strong>
          <span className="stat-box__sub">
            {stats.matchesWon}승 {stats.matchesLost}패 (총 {stats.matchesPlayed}매치)
          </span>
        </div>

        <div className="stat-box" data-testid="stat-rounds-played">
          <span className="stat-box__label">누적 라운드</span>
          <strong className="stat-box__value">{stats.roundsPlayed.toLocaleString()}라운드</strong>
          <span className="stat-box__sub">{avgRoundsPerMatch}</span>
        </div>

        {/* 나의 라운드별 완주 등수(1~4등) 비율 */}
        <div className="stat-box stat-box--wide" data-testid="stat-rank-distribution">
          <div className="rank-dist-head">
            <span className="stat-box__label">나의 라운드별 등수 비율</span>
            {unrankedOneTwoLoss > 0 && (
              <span className="stat-box__sub">원투 패배 {unrankedOneTwoLoss}회 제외</span>
            )}
          </div>

          <div className="rank-dist-bar" aria-hidden="true">
            {totalRanked > 0 ? (
              RANK_META.map(({ rank, tone }) => {
                const count = ranks[rank];
                if (count === 0) return null;
                const pct = (count / totalRanked) * 100;
                return (
                  <span
                    key={rank}
                    className={`rank-dist-bar__seg ${tone}`}
                    style={{ inlineSize: `${pct}%` }}
                  />
                );
              })
            ) : (
              <span className="rank-dist-bar__empty" />
            )}
          </div>

          <div className="rank-dist-grid">
            {RANK_META.map(({ rank, label, tone }) => {
              const count = ranks[rank];
              const pctText =
                totalRanked > 0 ? `${Math.round((count / totalRanked) * 100)}%` : '-';
              return (
                <div
                  key={rank}
                  className={`rank-dist-item ${tone}`}
                  data-testid={`stat-rank-${rank}`}
                >
                  <span className="rank-dist-item__label">{label}</span>
                  <strong className="rank-dist-item__pct">{pctText}</strong>
                  <span className="rank-dist-item__cnt">{count}회</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* 나의 플레이 성향 분석 */}
        <div
          className="stat-box stat-box--wide playstyle-card"
          data-testid="stat-playstyle-card"
        >
          <div className="playstyle-card__head">
            <span className="stat-box__label">나의 플레이 성향</span>
            {playstyle.ready ? (
              <span
                className={`playstyle-badge playstyle-badge--${playstyle.style}`}
                data-testid="stat-playstyle-badge"
              >
                {playstyle.styleLabel}
              </span>
            ) : (
              <span className="playstyle-badge playstyle-badge--pending" data-testid="stat-playstyle-badge">
                수집 중 {playstyle.roundsTracked}/{playstyle.minRounds}R
              </span>
            )}
          </div>

          {!playstyle.ready ? (
            <div className="playstyle-collecting" data-testid="stat-playstyle-collecting">
              <div
                className="playstyle-progress"
                role="progressbar"
                aria-label="성향 분석 라운드 수집 진행도"
                aria-valuenow={playstyle.roundsTracked}
                aria-valuemin={0}
                aria-valuemax={playstyle.minRounds}
              >
                <span
                  className="playstyle-progress__fill"
                  style={{ inlineSize: `${playstyleProgressPct}%` }}
                />
              </div>
              <p className="playstyle-card__summary">{playstyle.summary}</p>
            </div>
          ) : (
            <div className="playstyle-result" data-testid="stat-playstyle-result">
              <div className="playstyle-headline">
                <strong className="playstyle-headline__archetype" data-testid="stat-playstyle-archetype">
                  {playstyle.archetype}
                </strong>
                <span className="playstyle-headline__sample">
                  누적 {playstyle.roundsTracked}라운드 기준
                </span>
              </div>
              <p className="playstyle-card__summary">{playstyle.summary}</p>

              <div className="playstyle-spectrum">
                <div className="playstyle-spectrum__labels">
                  <span>수비 · 서포트</span>
                  <span>균형</span>
                  <span>공격 · 주도</span>
                </div>
                <div
                  className="playstyle-spectrum__track"
                  role="meter"
                  aria-label="공격 성향 스펙트럼 지수"
                  aria-valuenow={playstyle.styleIndex}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuetext={`${playstyle.styleLabel} (공격 지수 ${playstyle.styleIndex})`}
                >
                  <span className="playstyle-spectrum__midline" aria-hidden="true" />
                  <span
                    className={`playstyle-spectrum__thumb is-${playstyle.style}`}
                    style={{ insetInlineStart: `${playstyle.styleIndex}%` }}
                    title={`공격 지수 ${playstyle.styleIndex}`}
                  />
                </div>
              </div>

              <div className="playstyle-axes">
                {playstyle.axes.map((axis) => (
                  <div key={axis.key} className="playstyle-axis">
                    <div className="playstyle-axis__head">
                      <span className="playstyle-axis__label">{axis.label}</span>
                      <span className="playstyle-axis__detail">{axis.detail}</span>
                    </div>
                    <div className="playstyle-axis__bar" aria-hidden="true">
                      <span
                        className={`playstyle-axis__fill is-${axis.key}`}
                        style={{ inlineSize: `${axis.hasData ? axis.score : 0}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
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
            disabled={
              stats.matchesPlayed === 0 &&
              stats.roundsPlayed === 0 &&
              playstyle.roundsTracked === 0
            }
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

        <div className="dialog-footer__actions">
          <button
            type="button"
            className={`btn btn--sm ${copied ? 'btn--gold' : 'btn--primary'}`}
            onClick={handleCopyStats}
            data-testid="copy-stats-btn"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? '복사됨!' : '텍스트 복사'}</span>
          </button>
          <button type="button" className="btn btn--secondary btn--sm" onClick={handleClose}>
            닫기
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
