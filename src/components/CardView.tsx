import { formatCardName, formatRank } from '../engine/deck';
import type { Card, Suit } from '../engine/types';
import { getCardAssetDir } from '../utils/storage';
import type { CardTheme } from '../utils/storage';

interface CardViewProps {
  card?: Card;
  theme?: CardTheme;
  faceDown?: boolean;
  selected?: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  onClick?: () => void;
  /** 교환 카드 표시용 작은 라벨 (예: '좌측', '파트너', '우측') */
  badge?: string;
}

/** 선택된 테마(클래식 / 모던)에 따른 전체 56장 덱 개별 일러스트 WebP 경로 반환 */
function getCardArtSrc(card: Card, theme: CardTheme): string {
  const base = import.meta.env.BASE_URL;
  const dir = getCardAssetDir(theme);
  if (card.special !== null) {
    return `${base}${dir}/${card.special}.webp`;
  }
  return `${base}${dir}/${card.suit}-${card.rank}.webp`;
}

/** 4색 티츄 문양 유려한 아르누보 곡선 SVG 코너 아이콘 (옥·검·탑·별) */
export function SuitIcon({ suit, className = '' }: { suit: Suit; className?: string }) {
  switch (suit) {
    case 'jade':
      // 옥(Jade): 유려한 연화(오지 곡선) 보옥 심볼
      return (
        <svg viewBox="0 0 24 24" className={`suit-svg suit-svg--jade ${className}`} aria-hidden="true">
          <path
            d="M12 1.8 C13.7 6.2 17.8 10.3 22.2 12 C17.8 13.7 13.7 17.8 12 22.2 C10.3 17.8 6.2 13.7 1.8 12 C6.2 10.3 10.3 6.2 12 1.8 Z"
            fill="currentColor"
          />
          <path
            d="M12 6.8 C13.2 9.4 14.6 10.8 17.2 12 C14.6 13.2 13.2 14.6 12 17.2 C10.8 14.6 9.4 13.2 6.8 12 C9.4 10.8 10.8 9.4 12 6.8 Z"
            fill="var(--card-cutout, var(--card-ivory))"
            opacity="0.88"
          />
          <circle cx="12" cy="12" r="1.9" fill="currentColor" />
        </svg>
      );
    case 'sword':
      // 검(Sword): 초승달 날개 코등이를 품은 유려한 의장검 심볼
      return (
        <svg viewBox="0 0 24 24" className={`suit-svg suit-svg--sword ${className}`} aria-hidden="true">
          <path
            d="M12 1.4 C13.2 4.6 13.6 10.8 13.3 14.8 C15.2 15.1 17.2 14.3 18.8 12.8 C18.1 15.5 16 17.1 13.2 17.2 L13 20.6 C13.6 21.1 13.2 22.3 12 22.6 C10.8 22.3 10.4 21.1 11 20.6 L10.8 17.2 C8 17.1 5.9 15.5 5.2 12.8 C6.8 14.3 8.8 15.1 10.7 14.8 C10.4 10.8 10.8 4.6 12 1.4 Z"
            fill="currentColor"
          />
          <path d="M12 4.8 L12 14.2" stroke="var(--card-cutout, var(--card-ivory))" strokeWidth="0.9" strokeLinecap="round" opacity="0.8" />
        </svg>
      );
    case 'pagoda':
      // 탑(Pagoda): 유려하게 치켜올라간 3층 처마와 상륜부 누각 심볼
      return (
        <svg viewBox="0 0 24 24" className={`suit-svg suit-svg--pagoda ${className}`} aria-hidden="true">
          <path
            d="M12 1.6 L12.7 4.4 C14.2 6.1 16 7.1 18.2 7.5 C16.6 8.3 15.4 8.5 14.6 8.5 L15.2 10.2 C16.8 11.4 18.4 12.1 20.4 12.4 C18.7 13.4 17.3 13.6 16.3 13.6 L17 15.6 C18.6 16.6 20 17.2 21.8 17.5 C19.8 18.6 18 18.8 16.4 18.8 L16.4 21.6 L7.6 21.6 L7.6 18.8 C6 18.8 4.2 18.6 2.2 17.5 C4 17.2 5.4 16.6 7 15.6 L7.7 13.6 C6.7 13.6 5.3 13.4 3.6 12.4 C5.6 12.1 7.2 11.4 8.8 10.2 L9.4 8.5 C8.6 8.5 7.4 8.3 5.8 7.5 C8 7.1 9.8 6.1 11.3 4.4 Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'star':
      // 별(Star): 가늘고 유려하게 뻗는 8각 천체 성좌 심볼
      return (
        <svg viewBox="0 0 24 24" className={`suit-svg suit-svg--star ${className}`} aria-hidden="true">
          <path
            d="M12 1.2 L13.8 8.3 L18.9 5.1 L15.7 10.2 L22.8 12 L15.7 13.8 L18.9 18.9 L13.8 15.7 L12 22.8 L10.2 15.7 L5.1 18.9 L8.3 13.8 L1.2 12 L8.3 10.2 L5.1 5.1 L10.2 8.3 Z"
            fill="currentColor"
          />
          <circle cx="12" cy="12" r="1.7" fill="var(--card-cutout, var(--card-ivory))" opacity="0.88" />
        </svg>
      );
  }
}

/** 특수 카드용 모서리 짧은 라벨 */
function getSpecialShortLabel(special: NonNullable<Card['special']>): {
  symbol: string;
  korean: string;
} {
  switch (special) {
    case 'dragon':
      return { symbol: '龍', korean: '용' };
    case 'phoenix':
      return { symbol: '鳳', korean: '봉황' };
    case 'mahjong':
      return { symbol: '1', korean: '참새' };
    case 'dog':
      return { symbol: '犬', korean: '개' };
  }
}

export function CardView({
  card,
  theme = 'classic',
  faceDown = false,
  selected = false,
  highlighted = false,
  disabled = false,
  size = 'md',
  onClick,
  badge,
}: CardViewProps) {
  const base = import.meta.env.BASE_URL;
  const dir = getCardAssetDir(theme);

  if (faceDown || !card) {
    return (
      <div
        className={`tichu-card tichu-card--back tichu-card--theme-${theme} tichu-card--${size}`}
        aria-label="카드 뒷면"
      >
        <img
          src={`${base}${dir}/card-back.webp`}
          alt=""
          className="tichu-card__back-img"
          draggable={false}
        />
      </div>
    );
  }

  const artSrc = getCardArtSrc(card, theme);
  const isSpecial = card.special !== null;
  const suitClass = card.suit ? `tichu-card--${card.suit}` : `tichu-card--${card.special}`;
  const isPointCard =
    card.special === 'dragon' ||
    card.special === 'phoenix' ||
    card.rank === 5 ||
    card.rank === 10 ||
    card.rank === 13;

  const specialMeta = card.special ? getSpecialShortLabel(card.special) : null;
  const rankDisplay = specialMeta ? specialMeta.symbol : formatRank(card.rank);
  const accessibleName = formatCardName(card);

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={[
        'tichu-card',
        `tichu-card--theme-${theme}`,
        `tichu-card--${size}`,
        suitClass,
        'tichu-card--illustrated',
        selected ? 'is-selected' : '',
        highlighted ? 'is-highlighted' : '',
        disabled ? 'is-disabled' : '',
        onClick ? 'is-interactive' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClick={disabled ? undefined : onClick}
      disabled={onClick ? disabled : undefined}
      aria-pressed={onClick ? selected : undefined}
      aria-label={accessibleName}
      data-card-id={card.id}
    >
      {/* 교환 지정 배지 */}
      {badge && <span className="tichu-card__badge">{badge}</span>}

      {/* 좌상단 랭크 + 유려한 문양 인덱스 */}
      <span className="tichu-card__corner tichu-card__corner--tl">
        <span className="tichu-card__rank">{rankDisplay}</span>
        {card.suit ? (
          <SuitIcon suit={card.suit} className="tichu-card__corner-suit" />
        ) : (
          <span className="tichu-card__special-tag">{specialMeta?.korean}</span>
        )}
      </span>

      {/* 전체 56장 풀 일러스트 아트워크 */}
      <span className="tichu-card__center">
        <span className="tichu-card__art-frame">
          <img
            src={artSrc}
            alt=""
            className="tichu-card__art-img"
            loading="eager"
            decoding="async"
            draggable={false}
          />
        </span>
      </span>

      {/* 우하단 보조 인덱스 및 점수 카드 표시 */}
      <span className="tichu-card__corner tichu-card__corner--br" aria-hidden="true">
        {isPointCard && (
          <span className={`tichu-card__pts ${card.special === 'phoenix' ? 'is-neg' : ''}`}>
            {card.special === 'dragon'
              ? '+25'
              : card.special === 'phoenix'
                ? '-25'
                : card.rank === 5
                  ? '+5'
                  : '+10'}
          </span>
        )}
        {!isSpecial && card.suit && (
          <SuitIcon suit={card.suit} className="tichu-card__corner-suit" />
        )}
      </span>
    </Tag>
  );
}
