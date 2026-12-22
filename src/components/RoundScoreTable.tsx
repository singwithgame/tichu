import { getTeam } from '../engine/deck';
import type { GameState, RoundScoreBreakdown, Seat, Team, TichuCall } from '../engine/types';
import { ModalDialog } from './ModalDialog';

const SHORT_SEAT_NAME: Record<Seat, string> = {
  0: '나',
  1: '우측',
  2: '파트너',
  3: '좌측',
};

function formatSigned(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

function renderTeamBadges(
  round: RoundScoreBreakdown,
  team: Team,
) {
  const bombs = round.bombsUsed?.[team] ?? 0;
  const calls = round.tichuAdjustments.filter((a) => a.team === team);
  const isOneTwo = round.oneTwoTeam === team;

  if (!isOneTwo && calls.length === 0 && bombs === 0) return null;

  return (
    <div className="rscore-badges">
      {isOneTwo && <span className="rbadge rbadge--onetwo">원투</span>}
      {calls.map((adj) => (
        <span
          key={`${adj.seat}-${adj.call}`}
          className={`rbadge ${adj.success ? 'rbadge--ok' : 'rbadge--fail'}`}
        >
          {SHORT_SEAT_NAME[adj.seat]} {adj.call === 'grand' ? '라지' : '스몰'}{' '}
          {adj.success ? '✓' : '✗'}
        </span>
      ))}
      {bombs > 0 && <span className="rbadge rbadge--bomb">💥{bombs}</span>}
    </div>
  );
}

function renderLiveTeamBadges(
  tichuCalls: Record<Seat, TichuCall>,
  bombsUsed: { our: number; opp: number },
  team: Team,
) {
  const seats: Seat[] = team === 'our' ? [0, 2] : [1, 3];
  const activeCalls = seats
    .filter((s) => tichuCalls[s] !== 'none')
    .map((s) => ({ seat: s, call: tichuCalls[s] as Exclude<TichuCall, 'none'> }));
  const bombs = bombsUsed[team];

  if (activeCalls.length === 0 && bombs === 0) {
    return <span className="rscore-live-empty">-</span>;
  }

  return (
    <div className="rscore-badges">
      {activeCalls.map(({ seat, call }) => (
        <span key={`${seat}-${call}`} className="rbadge rbadge--pending">
          {SHORT_SEAT_NAME[seat]} {call === 'grand' ? '라지' : '스몰'}
        </span>
      ))}
      {bombs > 0 && <span className="rbadge rbadge--bomb">💥{bombs}</span>}
    </div>
  );
}

interface RoundScoreTableProps {
  game: GameState;
  /** 진행 중 라운드(아직 끝나지 않은 현재 라운드)의 실시간 티츄·폭탄 행 표시 여부 */
  showLiveRound?: boolean;
}

/**
 * 전체 라운드별 점수, 티츄 선언(성공/실패), 원투, 팀별 폭탄 사용 개수 및 합계 점수표
 */
export function RoundScoreTable({ game, showLiveRound = false }: RoundScoreTableProps) {
  const history = game.roundHistory;
  const totalBombs = history.reduce(
    (acc, r) => ({
      our: acc.our + (r.bombsUsed?.our ?? 0),
      opp: acc.opp + (r.bombsUsed?.opp ?? 0),
    }),
    { our: 0, opp: 0 },
  );

  const liveBombs = game.bombsUsedThisRound ?? { our: 0, opp: 0 };
  const isRoundOngoing =
    showLiveRound && game.phase !== 'round_summary' && game.phase !== 'match_over';

  const displayTotalBombs = isRoundOngoing
    ? { our: totalBombs.our + liveBombs.our, opp: totalBombs.opp + liveBombs.opp }
    : totalBombs;

  return (
    <div className="rscore-wrap" data-testid="round-history-table">
      <table className="rscore-table">
        <thead>
          <tr>
            <th>라운드</th>
            <th className="is-our">우리 팀</th>
            <th className="is-opp">상대 팀</th>
          </tr>
        </thead>
        <tbody>
          {history.map((round) => (
            <tr key={round.roundNumber}>
              <td className="rscore-round">R{round.roundNumber}</td>
              <td>
                <div className="rscore-cell">
                  <strong className="rscore-pts">{formatSigned(round.roundTotal.our)}</strong>
                  {renderTeamBadges(round, 'our')}
                </div>
              </td>
              <td>
                <div className="rscore-cell">
                  <strong className="rscore-pts">{formatSigned(round.roundTotal.opp)}</strong>
                  {renderTeamBadges(round, 'opp')}
                </div>
              </td>
            </tr>
          ))}

          {isRoundOngoing && (
            <tr className="rscore-live-row">
              <td className="rscore-round">R{game.roundNumber} 진행</td>
              <td>
                <div className="rscore-cell">
                  {renderLiveTeamBadges(game.tichuCalls, liveBombs, 'our')}
                </div>
              </td>
              <td>
                <div className="rscore-cell">
                  {renderLiveTeamBadges(game.tichuCalls, liveBombs, 'opp')}
                </div>
              </td>
            </tr>
          )}

          {history.length === 0 && !isRoundOngoing && (
            <tr>
              <td colSpan={3} className="rscore-empty">
                아직 완료된 라운드가 없습니다.
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr className="rscore-total-row">
            <td>합계</td>
            <td className="is-our">
              <div className="rscore-cell">
                <strong>{game.scores.our}</strong>
                {displayTotalBombs.our > 0 && (
                  <span className="rbadge rbadge--bomb">폭탄 {displayTotalBombs.our}</span>
                )}
              </div>
            </td>
            <td className="is-opp">
              <div className="rscore-cell">
                <strong>{game.scores.opp}</strong>
                {displayTotalBombs.opp > 0 && (
                  <span className="rbadge rbadge--bomb">폭탄 {displayTotalBombs.opp}</span>
                )}
              </div>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

interface ScoreHistoryModalProps {
  open: boolean;
  game: GameState;
  onClose: () => void;
}

/** 게임 도중 상단 점수판을 눌러 여는 전체 라운드 점수표 모달 */
export function ScoreHistoryModal({ open, game, onClose }: ScoreHistoryModalProps) {
  const ourActiveTichu = ([0, 2] as Seat[]).some((s) => game.tichuCalls[s] !== 'none');
  const oppActiveTichu = ([1, 3] as Seat[]).some((s) => game.tichuCalls[s] !== 'none');
  const hasAnyLiveInfo =
    ourActiveTichu ||
    oppActiveTichu ||
    (game.bombsUsedThisRound?.our ?? 0) > 0 ||
    (game.bombsUsedThisRound?.opp ?? 0) > 0;
  // 사용하지 않는 import 방지 및 팀 일관성 확인용
  void getTeam;

  return (
    <ModalDialog
      open={open}
      title="전체 라운드 점수표"
      dismissible
      onClose={onClose}
      maxWidth="md"
    >
      <RoundScoreTable game={game} showLiveRound />
      {!hasAnyLiveInfo && game.roundHistory.length === 0 && (
        <p className="modal-lead">
          1라운드가 진행 중입니다. 티츄 선언이나 폭탄 사용, 라운드 종료 시 기록이 여기에 누적됩니다.
        </p>
      )}
      <div className="dialog-footer">
        <button type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
          닫기
        </button>
      </div>
    </ModalDialog>
  );
}
