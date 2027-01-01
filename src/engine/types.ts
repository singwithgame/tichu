// 티츄(Tichu) 공식 룰 엔진의 핵심 타입 정의

/** 4개 일반 문양: 옥(초록), 검(검정), 탑(파랑), 별(빨강) */
export type Suit = 'jade' | 'sword' | 'pagoda' | 'star';

/** 특수 카드 4종 */
export type SpecialCardKind = 'mahjong' | 'dog' | 'phoenix' | 'dragon';

/** 카드 1장의 데이터 구조 */
export interface Card {
  /** 고유 식별자 (예: 'jade-14', 'special-dragon') */
  id: string;
  /** 일반 카드일 경우 문양, 특수 카드는 null */
  suit: Suit | null;
  /**
   * 기본 숫자 랭크:
   * - 개(dog): 0
   * - 참새(mahjong): 1
   * - 일반 카드: 2 ~ 14 (11=J, 12=Q, 13=K, 14=A)
   * - 봉황(phoenix): 15 (단, 실제 족보 가치는 상황에 따라 동적으로 계산)
   * - 용(dragon): 16
   */
  rank: number;
  /** 특수 카드 종류 (일반 카드는 null) */
  special: SpecialCardKind | null;
}

/**
 * 4명의 좌석 번호 (공식 티츄 반시계 진행 순서: 0 → 1 → 2 → 3 → 0)
 * - 0: 나 (하단, 우리 팀)
 * - 1: 오른쪽 상대 (우측, 상대 팀)
 * - 2: 파트너 (상단, 우리 팀)
 * - 3: 왼쪽 상대 (좌측, 상대 팀)
 */
export type Seat = 0 | 1 | 2 | 3;

/** 팀 구분: our(0, 2) vs opp(1, 3) */
export type Team = 'our' | 'opp';

/** 티츄 선언 상태 */
export type TichuCall = 'none' | 'small' | 'grand';

/** AI 난이도 3단계 */
export type Difficulty = 'beginner' | 'normal' | 'hard';

/** AI 실제 플레이 성향 3종 */
export type PlayStyle = 'aggressive' | 'balanced' | 'defensive';

/** 시작 화면에서 선택 가능한 좌석별 성향 설정 (랜덤 포함) */
export type PlayStyleSetting = PlayStyle | 'random';

/** AI 3개 좌석(1: 우측 상대, 2: 파트너, 3: 좌측 상대)별 개별 난이도 설정 */
export interface SeatDifficulties {
  1: Difficulty;
  2: Difficulty;
  3: Difficulty;
}

/** 실제 매치에 확정 배정된 좌석별 AI 성향 */
export interface SeatPlayStyles {
  1: PlayStyle;
  2: PlayStyle;
  3: PlayStyle;
}

/** 사용자가 지정한 좌석별 AI 성향 설정 ('random' 포함) */
export interface SeatPlayStyleSettings {
  1: PlayStyleSetting;
  2: PlayStyleSetting;
  3: PlayStyleSetting;
}

/** 티츄 공식 족보 종류 */
export type ComboType =
  | 'dog'
  | 'single'
  | 'pair'
  | 'steps'
  | 'triple'
  | 'full_house'
  | 'straight'
  | 'bomb_four'
  | 'bomb_straight_flush';

/** 판별 완료된 카드 조합(족보) */
export interface Combination {
  type: ComboType;
  /** 이 족보를 구성하는 카드 목록 */
  cards: Card[];
  /**
   * 같은 족보끼리 대소를 비교하는 핵심 값:
   * - single: 1(참새), 1.5(봉황 선공), 2~14, prev+0.5(봉황 후공), 16(용)
   * - pair / triple / bomb_four: 해당 숫자 랭크 (2~14)
   * - full_house: 트리플(3장)의 랭크 (2~14)
   * - straight / steps / bomb_straight_flush: 가장 높은 끝 카드 랭크
   */
  mainRank: number;
  /** 조합에 포함된 총 카드 수 (스트레이트·연속페어·스티플 폭탄 비교에 필수) */
  length: number;
  /** 폭탄 여부 (내 차례가 아니어도 끼어들기 가능) */
  isBomb: boolean;
  /** 봉황이 와일드카드로 대체한 랭크 (없으면 null) */
  phoenixAsRank: number | null;
}

/** 교환 카드 3장 지정 */
export interface ExchangeSelection {
  toLeft: Card;
  toPartner: Card;
  toRight: Card;
}

/** 내가 받은 교환 카드 기록 */
export interface ReceivedExchange {
  fromLeft: Card;
  fromPartner: Card;
  fromRight: Card;
}

/** 현재 테이블 위 트릭 상태 */
export interface TrickState {
  /** 이 트릭에 쌓인 모든 카드 (트릭 승리 시 회수) */
  pile: Card[];
  /** 현재 테이블 최상단 조합 (비어 있으면 선공 차례) */
  currentCombo: Combination | null;
  /** 현재 최상단 조합을 낸 좌석 */
  lastPlayer: Seat | null;
  /** 마지막 플레이 이후 패스한 좌석 목록 */
  passedSeats: Seat[];
  /** 트릭의 마지막 플레이 내역 (UI 표시용) */
  history: Array<{ seat: Seat; combo: Combination }>;
}

/** 한 라운드의 정산 상세 내역 */
export interface RoundScoreBreakdown {
  roundNumber: number;
  /** 원투(1·2등이 같은 팀) 달성 팀, 아니면 null */
  oneTwoTeam: Team | null;
  /** 라운드 종료 시 완주 순서 (최대 3~4명) */
  finishOrder: Seat[];
  /** 카드 점수(또는 원투 200점) 기본 득점 */
  cardPoints: { our: number; opp: number };
  /** 라지/스몰 티츄 보너스 및 페널티 내역 */
  tichuAdjustments: Array<{
    seat: Seat;
    team: Team;
    call: Exclude<TichuCall, 'none'>;
    success: boolean;
    delta: number;
  }>;
  /** 이번 라운드 팀별 폭탄 사용 개수 */
  bombsUsed: { our: number; opp: number };
  /** 라운드 종료 시 각 좌석의 획득 트릭 점수 및 남은 손패 점수 (정산표 복기용) */
  seatPoints?: Record<Seat, { wonTrickPoints: number; remainingHandPoints: number }>;
  /** 이번 라운드 사용자(좌석 0)의 플레이 성향 행동 집계 */
  playerBehavior?: PlayerBehaviorStats;
  /** 라운드 최종 득점 합계 */
  roundTotal: { our: number; opp: number };
  /** 라운드 반영 후 누적 총점 */
  cumulativeScores: { our: number; opp: number };
}

/** 라운드 진행 단계 */
export type RoundPhase =
  | 'grand_tichu'     // 8장 선배분 → 라지 티츄 선언 단계
  | 'exchange'        // 14장 배분 완료 → 3장 교환 선택 단계
  | 'exchange_review' // 받은 카드 3장 확인 후 라운드 시작 대기
  | 'playing'         // 본 게임 진행 중
  | 'wish_select'     // 사용자가 참새를 냈을 때 소원 숫자 선택 대기
  | 'dragon_gift'     // 사용자가 용으로 트릭 승리 시 양도할 상대 선택 대기
  | 'round_summary'   // 라운드 정산표 확인
  | 'match_over';     // 1000점 매치 최종 종료

/** 전체 게임 상태 (JSON 직렬화 가능 → 로컬 자동 저장 완벽 지원) */
export interface GameState {
  /** 상태 스키마 버전 (향후 업데이트 호환성) */
  version: 1;
  /** 현재 매치 고유 ID */
  matchId: string;
  /** 좌석별 AI 난이도 */
  difficulties: SeatDifficulties;
  /** 이번 매치에 확정 배정된 좌석별 AI 성향 (랜덤 설정 시 매치 시작 때 확정) */
  playStyles: SeatPlayStyles;
  /** 현재 라운드 번호 (1부터 시작) */
  roundNumber: number;
  /** 누적 점수 (공식 1000점 선취) */
  scores: { our: number; opp: number };
  /** 현재 라운드 단계 */
  phase: RoundPhase;
  /** 전체 56장 중 8장 이후 배분될 나머지 6장 (grand_tichu 단계에서만 사용) */
  pendingSixCards: Record<Seat, Card[]>;
  /** 각 좌석이 현재 손에 쥐고 있는 카드 */
  hands: Record<Seat, Card[]>;
  /** 각 좌석이 라지 티츄 선택을 완료했는지 여부 */
  grandTichuDecided: Record<Seat, boolean>;
  /** 각 좌석의 티츄 선언 상태 */
  tichuCalls: Record<Seat, TichuCall>;
  /** 각 좌석이 이번 라운드에서 첫 카드를 이미 냈는지 여부 (스몰 티츄 가능 여부 판단) */
  hasPlayedCard: Record<Seat, boolean>;
  /** 각 좌석이 이번 라운드에 획득한 트릭 카드 더미 */
  wonTricks: Record<Seat, Card[]>;
  /** 라운드 중 이미 빠져나간(손패 0장) 좌석 순서 */
  finishOrder: Seat[];
  /** 현재 턴을 가진 좌석 */
  currentTurn: Seat;
  /** 현재 테이블 트릭 상태 */
  trick: TrickState;
  /** 현재 발동 중인 참새 소원 숫자 (2~14, 없으면 null) */
  activeWish: number | null;
  /** 참새 소원 선택을 기다리는 좌석 (phase === 'wish_select'일 때) */
  pendingWishSeat: Seat | null;
  /** 용 양도 선택을 기다리는 정보 (phase === 'dragon_gift'일 때) */
  pendingDragonGift: {
    winner: Seat;
    pile: Card[];
    nextLeader: Seat;
    endsRoundAfterGift: boolean;
  } | null;
  /** 이번 라운드에서 내가 받은 교환 카드 (exchange_review 표시용) */
  myReceivedExchange: ReceivedExchange | null;
  /** AI가 기억하는 교환 정보 (자기 자신이 주고받은 카드만 기록, 공정성 유지) */
  exchangeMemory: Record<Seat, { givenTo: Partial<Record<Seat, Card>>; receivedFrom: Partial<Record<Seat, Card>> }>;
  /** 이번 라운드 동안 공개된(버려진/트릭에 나온) 카드 목록 (공정 카운팅용) */
  playedCardsPublic: Card[];
  /** 이번 라운드 동안 팀별 폭탄 사용 개수 */
  bombsUsedThisRound: { our: number; opp: number };
  /** 현재 라운드에서 누적 중인 사용자(좌석 0)의 성향 행동 집계 */
  currentRoundBehavior?: PlayerBehaviorStats;
  /** 최근 액션 로그 (간단한 상황 안내용) */
  lastActionText: string;
  /** 라운드 종료 시 정산 결과 */
  lastRoundBreakdown: RoundScoreBreakdown | null;
  /** 매치 내 모든 라운드 기록 */
  roundHistory: RoundScoreBreakdown[];
  /** 매치 승자 (phase === 'match_over'일 때) */
  matchWinner: Team | null;
  /** 통계 중복 저장 방지 플래그 */
  statsRecorded: boolean;
  /** 성향 행동 통계에 이미 반영된 완료 라운드 수 (중복 누적 방지) */
  behaviorRecordedRounds?: number;
}

/** 사용자(좌석 0)의 플레이 성향 분석용 누적 행동 지표 */
export interface PlayerBehaviorStats {
  /** 행동 데이터가 수집된 완료 라운드 수 */
  roundsTracked: number;
  /** 내가 스몰/라지 티츄를 선언한 횟수 */
  tichuCalls: number;
  /** 내가 라지 티츄를 선언한 횟수 */
  grandTichuCalls: number;
  /** 내가 선언한 티츄에 성공한 횟수 */
  tichuSuccesses: number;
  /** 내가 선공으로 낸 총 횟수 (개 제외) */
  leadPlays: number;
  /** 선공 시 2장 이상 조합으로 출격한 횟수 */
  multiCardLeads: number;
  /** 상대 트릭을 내 일반 패로 이길 수 있었던 자발적 기회 수 (소원 강제 제외) */
  oppFollowOpportunities: number;
  /** 상대 트릭을 이길 수 있을 때 실제로 응수한 횟수 */
  oppFollowPlays: number;
  /** 카드 교환을 완료한 라운드 수 */
  exchangesCount: number;
  /** 파트너에게 고가치 카드(용·봉황·개·A·K)를 건넨 횟수 */
  partnerGoodExchanges: number;
  /** 파트너가 이기고 있는 트릭을 내 일반 패로 덮을 수 있었던 기회 수 */
  partnerFollowOpportunities: number;
  /** 파트너가 이기고 있는 트릭에 패스(양보)한 횟수 */
  partnerYields: number;
  /** 개(Dog)를 내어 파트너에게 선을 넘긴 횟수 */
  dogPlays: number;
  /** 내가 사용한 총 폭탄 횟수 */
  bombsPlayed: number;
  /** 내 차례가 아닐 때 폭탄으로 끼어든 횟수 */
  interruptBombs: number;
  /** 고득점(15점+) 트릭 또는 상대 2장 이하 위기에서 이길 수 있었던 기회 수 */
  clutchDefenseOpportunities: number;
  /** 그 위기 상황에서 실제로 막아낸 횟수 */
  clutchDefensePlays: number;
}

/** 나의 라운드별 완주 등수(1~4등) 누적 횟수 */
export interface FinishRankCounts {
  1: number;
  2: number;
  3: number;
  4: number;
}

/** 기기 로컬에 저장되는 오프라인 전적 통계 */
export interface LocalStats {
  matchesPlayed: number;
  matchesWon: number;
  matchesLost: number;
  highestScore: number;
  roundsPlayed: number;
  /** 나의 라운드별 등수(1~4등) 달성 횟수 */
  finishRankCounts: FinishRankCounts;
  oneTwosAchieved: number;
  oneTwosConceded: number;
  smallTichuAttempted: number;
  smallTichuSucceeded: number;
  grandTichuAttempted: number;
  grandTichuSucceeded: number;
  /** 사용자(좌석 0) 플레이 성향 분석용 행동 누적 통계 */
  behavior?: PlayerBehaviorStats;
}
