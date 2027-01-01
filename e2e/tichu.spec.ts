import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const SCREENSHOT_DIR =
  '/home/singwith/.gemini/antigravity/brain/0a03f6df-2e45-4d62-b2aa-6b2d6369d1d7/scratch';

/** 페이지의 모든 <img>가 깨지지 않고 정상 로드되었는지 확인 */
async function assertAllImagesLoaded(page: Page) {
  const broken = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img'));
    await Promise.all(
      imgs.map(
        (img) =>
          img.complete ||
          new Promise((resolve) => {
            img.addEventListener('load', resolve, { once: true });
            img.addEventListener('error', resolve, { once: true });
          }),
      ),
    );
    return imgs
      .filter((img) => !img.complete || img.naturalWidth === 0)
      .map((img) => img.src);
  });
  expect(broken, `깨진 이미지 발견: ${broken.join(', ')}`).toHaveLength(0);
}

test.describe('솔로 티츄 E2E 실전 검증', () => {
  test('데스크톱 가로(1280x800): 좌석별 난이도, 라지티츄, 3장 교환, 본 게임, 자동 저장·이어하기', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    // 시작 화면: 앱 이름(Tichu Training), 설치 안내 및 전적 모달, 방 설정 확인
    await expect(page.getByRole('heading', { name: 'Tichu Training', exact: true })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('광고 없이');
    await expect(page.locator('body')).not.toContainText('100% 공식 룰');
    await assertAllImagesLoaded(page);

    // 가이드 링크 확인 (새 탭으로 공식 티츄 가이드 연결)
    const guideLink = page.getByTestId('open-guide-link');
    await expect(guideLink).toBeVisible();
    await expect(guideLink).toHaveAttribute(
      'href',
      'https://singwithgame.github.io/docs/tichu/tichu_guide',
    );
    await expect(guideLink).toHaveAttribute('target', '_blank');

    // 앱 설치 안내 모달 열기/닫기
    await page.getByTestId('open-install-btn').click();
    await expect(page.getByRole('heading', { name: '앱 설치 안내' })).toBeVisible();
    await page.getByRole('button', { name: '닫기' }).first().click();

    // 게임 설정 아코디언이 기본으로 접혀 있는지 확인 → 펼쳐서 설정 조정 → 다시 접은 상태 스크린샷
    const startScope = page.locator('.start-screen');
    const settingsAccordion = startScope.getByTestId('start-settings-accordion');
    await expect(settingsAccordion).not.toHaveAttribute('open', '');
    await startScope.getByTestId('start-settings-toggle').click();
    await expect(settingsAccordion).toHaveAttribute('open', '');

    await expect(startScope.getByTestId('card-theme-minimal')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await startScope.getByTestId('ai-delay-700').click();
    await expect(startScope.getByTestId('ai-delay-700')).toHaveAttribute('aria-pressed', 'true');
    await startScope.getByTestId('toggle-trick-points').click();
    await expect(startScope.getByTestId('toggle-trick-points')).toHaveAttribute(
      'aria-checked',
      'true',
    );
    // 다시 접어 깔끔한 시작 화면 상태 확인
    await startScope.getByTestId('start-settings-toggle').click();
    await expect(settingsAccordion).not.toHaveAttribute('open', '');

    // 도전 모드 프리셋 선택 (파트너 입문 + 상대 숙련) + 성향 설정 (파트너 공격, 왼쪽 상대 수비, 오른쪽 상대 랜덤)
    await page.getByRole('button', { name: /도전 모드/ }).click();
    await expect(page.getByRole('button', { name: /도전 모드/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByTestId('style-all-random-btn').click();
    await expect(page.getByTestId('seat-1-style-random')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('seat-2-style-aggressive').click();
    await page.getByTestId('seat-3-style-defensive').click();
    await expect(page.getByTestId('seat-2-style-aggressive')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByTestId('seat-3-style-defensive')).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    // 전적 통계 네이티브 <dialog> 열기: 나의 라운드별 등수 비율 & 원투 달성/당함 표시 확인
    await page.getByRole('button', { name: '전적' }).click();
    await expect(page.getByRole('heading', { name: '오프라인 전적 통계' })).toBeVisible();
    await expect(page.getByTestId('stat-rank-distribution')).toBeVisible();
    await expect(page.getByTestId('stat-playstyle-card')).toBeVisible();
    await expect(page.getByTestId('stat-playstyle-collecting')).toBeVisible();
    await expect(page.getByTestId('stat-playstyle-badge')).toContainText('수집 중 0/10R');
    await expect(page.getByTestId('stat-rank-1')).toBeVisible();
    await expect(page.getByTestId('stat-rank-4')).toBeVisible();
    await expect(page.getByTestId('stat-onetwo-won')).toBeVisible();
    await expect(page.getByTestId('stat-onetwo-lost')).toBeVisible();
    await page.getByRole('button', { name: '닫기' }).first().click();

    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-start-desktop.png` });

    // 새 1000점 매치 시작 → 8장 선배분 단계
    await page.getByTestId('start-new-match-btn').click();
    await expect(page.getByTestId('grand-tichu-panel')).toBeVisible();
    await expect(page.locator('[data-testid="player-hand"] .tichu-card')).toHaveCount(8);
    await assertAllImagesLoaded(page);

    // 좌석 난이도·성향 배지 검증 (도전 모드: 파트너 입문·공격, 왼쪽 상대 숙련·수비, 오른쪽 상대 숙련·랜덤확정)
    await expect(page.getByTestId('seat-panel-2')).toContainText('입문·공격');
    await expect(page.getByTestId('seat-panel-3')).toContainText('숙련·수비');
    await expect(page.getByTestId('seat-panel-1')).toContainText(/숙련·(공격|균형|수비)/);

    // 라지 티츄 확인 모달 열림/취소 동작 검증 → 패스 → 14장 배분 및 교환 단계
    await page.getByTestId('grand-tichu-yes').click();
    await expect(page.getByRole('heading', { name: '라지 티츄 선언 확인' })).toBeVisible();
    await page.getByTestId('tichu-cancel-btn').click();
    await expect(page.getByTestId('grand-tichu-panel')).toBeVisible();

    await page.getByTestId('grand-tichu-no').click();
    await expect(page.getByTestId('exchange-panel')).toBeVisible();
    await expect(page.locator('[data-testid="player-hand"] .tichu-card')).toHaveCount(14);
    await assertAllImagesLoaded(page);

    // 카드 클릭 후 마우스가 올라가 있어도 확실히 위로 올라오는지(translateY -14px) 검증!
    const firstHandCard = page.locator('[data-testid="player-hand"] .tichu-card').nth(0);
    const beforeBox = await firstHandCard.boundingBox();
    await firstHandCard.click();
    await page.waitForTimeout(220);
    const afterBox = await firstHandCard.boundingBox();
    expect((beforeBox?.y ?? 0) - (afterBox?.y ?? 0)).toBeGreaterThanOrEqual(10);
    await firstHandCard.click();
    await page.waitForTimeout(120);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-exchange-desktop.png` });

    // 카드 3장 선택 후 교환 완료
    const handCards = page.locator('[data-testid="player-hand"] .tichu-card');
    await handCards.nth(0).click();
    await handCards.nth(13).click();
    await handCards.nth(1).click();
    await expect(page.getByTestId('exchange-confirm-btn')).toBeEnabled();
    await page.getByTestId('exchange-confirm-btn').click();

    // 받은 카드 3장 확인 모달 → 라운드 시작
    await expect(page.getByRole('heading', { name: '교환으로 받은 카드' })).toBeVisible();
    await page.getByTestId('start-round-play-btn').click();

    // 본 게임 진입 확인: 좌·우·상단 카드 뒷면 팬 및 게임 중 설정 모달 확인
    await expect(page.locator('.game-layout')).toHaveAttribute('data-phase', 'playing');
    await expect(page.getByTestId('edge-fan-1')).toBeVisible();
    await expect(page.getByTestId('edge-fan-2')).toBeVisible();
    await expect(page.getByTestId('edge-fan-3')).toBeVisible();

    // 게임 중 상단 점수판 클릭 → 전체 라운드 점수표 모달 확인
    await page.getByTestId('open-score-history-btn').click();
    await expect(page.getByRole('heading', { name: '전체 라운드 점수표' })).toBeVisible();
    await expect(page.locator('dialog[open]').getByTestId('round-history-table')).toBeVisible();
    await page.locator('dialog[open]').getByRole('button', { name: '닫기' }).last().click();

    // 게임 중 설정 모달 열기 → 클래식 일러스트 테마로 전환 후 모든 카드 정상 로드 확인 → 다시 모던 미니멀(기본)로 복원
    await page.getByTestId('open-settings-btn').click();
    await expect(page.getByRole('heading', { name: '게임 설정' })).toBeVisible();
    await page.locator('dialog[open]').getByTestId('card-theme-classic').click();
    await expect(
      page.locator('dialog[open]').getByTestId('card-theme-classic'),
    ).toHaveAttribute('aria-pressed', 'true');
    await page.locator('dialog[open]').getByRole('button', { name: '완료' }).click();
    await assertAllImagesLoaded(page);

    await page.getByTestId('open-settings-btn').click();
    await page.locator('dialog[open]').getByTestId('card-theme-minimal').click();
    await page.locator('dialog[open]').getByRole('button', { name: '완료' }).click();

    await page.waitForTimeout(1600);
    await assertAllImagesLoaded(page);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-playing-desktop.png` });

    // 자동 저장 및 새로고침 이어하기 검증
    await page.reload();
    await expect(page.getByRole('button', { name: '이어하기' })).toBeVisible();
    await page.getByRole('button', { name: '이어하기' }).click();
    await expect(page.locator('.game-layout')).toHaveAttribute('data-phase', 'playing');

    expect(errors, `콘솔/페이지 에러 발생: ${errors.join(' | ')}`).toHaveLength(0);
  });

  test('모바일 세로(390x844): 14장 손패 2줄 깔끔 배치 및 가로 넘침 0 확인', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-start-mobile.png` });

    await page.getByTestId('start-new-match-btn').click();
    await page.getByTestId('grand-tichu-no').click();
    await expect(page.locator('[data-testid="player-hand"] .tichu-card')).toHaveCount(14);

    // 14장이 세로 화면에서 정확히 2줄(위 7장, 아래 7장)로 배치되고 가로 스크롤이 없는지 검증
    const layoutMetrics = await page.evaluate(() => {
      const cards = Array.from(
        document.querySelectorAll('[data-testid="player-hand"] .tichu-card'),
      );
      const rects = cards.map((el) => el.getBoundingClientRect());
      const row1Y = rects[0].top;
      const row2Y = rects[7].top;
      return {
        docScrollWidth: document.documentElement.scrollWidth,
        docClientWidth: document.documentElement.clientWidth,
        row1Y,
        row2Y,
        cardWidth: rects[0].width,
      };
    });

    expect(layoutMetrics.docScrollWidth).toBeLessThanOrEqual(layoutMetrics.docClientWidth + 1);
    expect(layoutMetrics.row2Y).toBeGreaterThan(layoutMetrics.row1Y + 20);
    expect(layoutMetrics.cardWidth).toBeGreaterThanOrEqual(42);

    // 교환 완료 후 본 게임 스크린샷
    const handCards = page.locator('[data-testid="player-hand"] .tichu-card');
    await handCards.nth(0).click();
    await handCards.nth(12).click();
    await handCards.nth(1).click();
    await page.getByTestId('exchange-confirm-btn').click();
    await page.getByTestId('start-round-play-btn').click();
    await page.waitForTimeout(1400);

    // 모바일 패스·내기 중앙 대형 버튼 크기 및 좌·우·상단 카드 뒷면 팬 확인
    const playBtnBox = await page.getByTestId('play-btn').boundingBox();
    expect(playBtnBox?.height ?? 0).toBeGreaterThanOrEqual(42);
    await expect(page.getByTestId('edge-fan-2')).toBeVisible();
    await expect(page.getByTestId('edge-fan-3')).toBeVisible();
    await expect(page.getByTestId('edge-fan-1')).toBeVisible();

    await assertAllImagesLoaded(page);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-playing-mobile.png` });

    expect(errors).toHaveLength(0);
  });

  test('스마트 폭탄 끼어들기 2.8초 대기 UI 및 원클릭 폭탄 투하 E2E 검증', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });

    // 상대(1번)가 A 싱글을 낸 직후(현재 차례 2번), 나(0번)가 7 포카드 폭탄을 쥐고 있는 상태 주입
    const bombScenarioState = {
      version: 1,
      matchId: 'e2e-bomb-test',
      difficulties: { 1: 'normal', 2: 'normal', 3: 'normal' },
      roundNumber: 8,
      scores: { our: 765, opp: 435 },
      phase: 'playing',
      pendingSixCards: { 0: [], 1: [], 2: [], 3: [] },
      hands: {
        0: [
          { id: 'jade-7', suit: 'jade', rank: 7, special: null },
          { id: 'sword-7', suit: 'sword', rank: 7, special: null },
          { id: 'pagoda-7', suit: 'pagoda', rank: 7, special: null },
          { id: 'star-7', suit: 'star', rank: 7, special: null },
          { id: 'special-dragon', suit: null, rank: 16, special: 'dragon' },
          { id: 'special-phoenix', suit: null, rank: 15, special: 'phoenix' },
        ],
        1: [
          { id: 'jade-9', suit: 'jade', rank: 9, special: null },
          { id: 'star-10', suit: 'star', rank: 10, special: null },
        ],
        2: [
          { id: 'sword-4', suit: 'sword', rank: 4, special: null },
          { id: 'pagoda-5', suit: 'pagoda', rank: 5, special: null },
        ],
        3: [
          { id: 'jade-3', suit: 'jade', rank: 3, special: null },
          { id: 'star-8', suit: 'star', rank: 8, special: null },
        ],
      },
      grandTichuDecided: { 0: true, 1: true, 2: true, 3: true },
      tichuCalls: { 0: 'none', 1: 'small', 2: 'none', 3: 'none' },
      hasPlayedCard: { 0: true, 1: true, 2: true, 3: true },
      wonTricks: { 0: [], 1: [], 2: [], 3: [] },
      finishOrder: [],
      currentTurn: 2,
      trick: {
        pile: [{ id: 'star-14', suit: 'star', rank: 14, special: null }],
        currentCombo: {
          type: 'single',
          cards: [{ id: 'star-14', suit: 'star', rank: 14, special: null }],
          mainRank: 14,
          length: 1,
          isBomb: false,
          phoenixAsRank: null,
        },
        lastPlayer: 1,
        passedSeats: [],
        history: [
          {
            seat: 1,
            combo: {
              type: 'single',
              cards: [{ id: 'star-14', suit: 'star', rank: 14, special: null }],
              mainRank: 14,
              length: 1,
              isBomb: false,
              phoenixAsRank: null,
            },
          },
        ],
      },
      activeWish: null,
      pendingWishSeat: null,
      pendingDragonGift: null,
      myReceivedExchange: null,
      exchangeMemory: {
        0: { givenTo: {}, receivedFrom: {} },
        1: { givenTo: {}, receivedFrom: {} },
        2: { givenTo: {}, receivedFrom: {} },
        3: { givenTo: {}, receivedFrom: {} },
      },
      playedCardsPublic: [{ id: 'star-14', suit: 'star', rank: 14, special: null }],
      lastActionText: '오른쪽 상대: A 싱글',
      lastRoundBreakdown: null,
      roundHistory: [
        {
          roundNumber: 1,
          oneTwoTeam: 'our',
          cardPoints: { our: 200, opp: 0 },
          tichuAdjustments: [
            { seat: 2, team: 'our', call: 'small', success: true, delta: 100 },
          ],
          bombsUsed: { our: 1, opp: 0 },
          roundTotal: { our: 300, opp: 0 },
          cumulativeScores: { our: 300, opp: 0 },
        },
        {
          roundNumber: 2,
          oneTwoTeam: null,
          cardPoints: { our: 35, opp: 65 },
          tichuAdjustments: [
            { seat: 1, team: 'opp', call: 'grand', success: true, delta: 200 },
          ],
          bombsUsed: { our: 0, opp: 1 },
          roundTotal: { our: 35, opp: 265 },
          cumulativeScores: { our: 335, opp: 265 },
        },
        {
          roundNumber: 3,
          oneTwoTeam: null,
          cardPoints: { our: 80, opp: 20 },
          tichuAdjustments: [
            { seat: 0, team: 'our', call: 'small', success: true, delta: 100 },
            { seat: 3, team: 'opp', call: 'small', success: false, delta: -100 },
          ],
          bombsUsed: { our: 0, opp: 0 },
          roundTotal: { our: 180, opp: -80 },
          cumulativeScores: { our: 515, opp: 185 },
        },
        {
          roundNumber: 4,
          oneTwoTeam: 'opp',
          cardPoints: { our: 0, opp: 200 },
          tichuAdjustments: [],
          bombsUsed: { our: 0, opp: 1 },
          roundTotal: { our: 0, opp: 200 },
          cumulativeScores: { our: 515, opp: 385 },
        },
        {
          roundNumber: 5,
          oneTwoTeam: null,
          cardPoints: { our: 60, opp: 40 },
          tichuAdjustments: [],
          bombsUsed: { our: 0, opp: 0 },
          roundTotal: { our: 60, opp: 40 },
          cumulativeScores: { our: 575, opp: 425 },
        },
        {
          roundNumber: 6,
          oneTwoTeam: null,
          cardPoints: { our: 95, opp: 5 },
          tichuAdjustments: [
            { seat: 0, team: 'our', call: 'small', success: true, delta: 100 },
          ],
          bombsUsed: { our: 1, opp: 0 },
          roundTotal: { our: 195, opp: 5 },
          cumulativeScores: { our: 770, opp: 430 },
        },
        {
          roundNumber: 7,
          oneTwoTeam: null,
          cardPoints: { our: -5, opp: 5 },
          tichuAdjustments: [],
          bombsUsed: { our: 0, opp: 0 },
          roundTotal: { our: -5, opp: 5 },
          cumulativeScores: { our: 765, opp: 435 },
        },
      ],
      matchWinner: null,
      statsRecorded: false,
    };

    await page.addInitScript((saved) => {
      window.localStorage.setItem('solo-tichu:saved-game:v1', JSON.stringify(saved));
      window.localStorage.setItem(
        'solo-tichu:stats:v1',
        JSON.stringify({
          matchesPlayed: 8,
          matchesWon: 5,
          matchesLost: 3,
          highestScore: 1185,
          roundsPlayed: 42,
          finishRankCounts: { 1: 15, 2: 12, 3: 8, 4: 5 },
          oneTwosAchieved: 4,
          oneTwosConceded: 2,
          smallTichuAttempted: 10,
          smallTichuSucceeded: 7,
          grandTichuAttempted: 3,
          grandTichuSucceeded: 2,
          behavior: {
            roundsTracked: 20,
            tichuCalls: 5,
            grandTichuCalls: 1,
            tichuSuccesses: 4,
            leadPlays: 30,
            multiCardLeads: 20,
            oppFollowOpportunities: 40,
            oppFollowPlays: 36,
            exchangesCount: 20,
            partnerGoodExchanges: 7,
            partnerFollowOpportunities: 12,
            partnerYields: 6,
            dogPlays: 2,
            bombsPlayed: 5,
            interruptBombs: 4,
            clutchDefenseOpportunities: 10,
            clutchDefensePlays: 8,
          },
        }),
      );
    }, bombScenarioState);

    await page.goto('/');
    await page.getByRole('button', { name: '이어하기' }).click();

    // 스마트 폭탄 끼어들기 바, 우측 상대(1) 티츄 강조 스타일 및 방향 포인터 확인!
    await expect(page.getByTestId('bomb-interrupt-bar')).toBeVisible();
    await expect(page.getByTestId('seat-panel-1')).toHaveClass(/is-tichu-small/);
    await expect(page.getByTestId('trick-owner-pointer')).toHaveAttribute('data-owner-seat', '1');

    // 상황 안내 메시지(.trick-meta)가 파트너 구역 아래가 아니라 내 카드 구역 바로 위(트릭 카드 아래)에 위치하는지 확인
    const comboBox = await page.getByTestId('table-combo').boundingBox();
    const metaBox = await page.getByTestId('trick-meta').boundingBox();
    const handBox = await page.getByTestId('player-hand').boundingBox();
    expect(metaBox?.y ?? 0).toBeGreaterThan((comboBox?.y ?? 0) + (comboBox?.height ?? 0) - 4);
    expect((metaBox?.y ?? 0) + (metaBox?.height ?? 0)).toBeLessThan(handBox?.y ?? 9999);

    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-bomb-interrupt.png` });

    // 원클릭 폭탄 투하 → 포인터가 나(0)로 전환 & 전체 라운드 점수표에 우리 팀 폭탄 1회 기록 확인!
    await page.getByTestId('quick-bomb-btn').click();
    await expect(page.getByTestId('table-combo')).toContainText('7 포카드 폭탄!');
    await expect(page.getByTestId('trick-owner-pointer')).toHaveAttribute('data-owner-seat', '0');
    await expect(page.locator('[data-testid="player-hand"] .tichu-card')).toHaveCount(2);
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-bomb-after-play.png` });

    await page.getByTestId('open-score-history-btn').click();
    await expect(page.locator('dialog[open]').getByTestId('round-history-table')).toContainText('💥1');
    await expect(page.locator('dialog[open]').getByTestId('round-history-table')).toContainText('원투');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-score-history.png` });
    await page.locator('dialog[open]').getByRole('button', { name: '닫기' }).last().click();

    // 전적 통계 모달 스크린샷, 나의 라운드별 등수 비율 검증 (15/40 = 38%) 및 텍스트 복사 검증
    await page.getByRole('button', { name: '전적 통계 보기' }).click();
    await expect(page.locator('dialog[open]')).not.toContainText('최고 점수');
    await expect(page.getByTestId('stat-rounds-played')).toContainText('42라운드');
    await expect(page.getByTestId('stat-rank-1')).toContainText('38%');
    await expect(page.getByTestId('stat-rank-1')).toContainText('15회');
    await expect(page.getByTestId('stat-rank-4')).toContainText('13%');
    await expect(page.getByTestId('stat-playstyle-result')).toBeVisible();
    await expect(page.getByTestId('stat-playstyle-badge')).toContainText('공격적');
    await expect(page.getByTestId('stat-playstyle-archetype')).toContainText('정확한 승부사');

    // 클립보드 가로채기로 메신저 공유용 텍스트 복사 내용 및 버튼 피드백 검증
    await page.evaluate(() => {
      (window as unknown as { __copiedText?: string }).__copiedText = '';
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            (window as unknown as { __copiedText?: string }).__copiedText = text;
          },
        },
      });
    });
    await page.getByTestId('copy-stats-btn').click();
    await expect(page.getByTestId('copy-stats-btn')).toContainText('복사됨!');
    const copiedText = await page.evaluate(
      () => (window as unknown as { __copiedText?: string }).__copiedText ?? '',
    );
    expect(copiedText).toContain('🃏 Tichu 게임 통계');
    expect(copiedText).not.toContain('최고 점수');
    expect(copiedText).toContain('총 42라운드');
    expect(copiedText).toContain('1등 38% (15회)');
    expect(copiedText).toContain('4등 13% (5회)');
    expect(copiedText).toContain('원투:');
    expect(copiedText).toContain('🎯 내 성향: 공격적');

    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-stats-modal.png` });
    await page.locator('dialog[open]').getByRole('button', { name: '닫기' }).last().click();

    expect(errors).toHaveLength(0);
  });

  test('원투 승리 → 라운드 정산표 표시 → 다음 라운드 진입 & PWA 매니페스트 검증', async ({
    page,
    request,
  }) => {
    // PWA 매니페스트 및 서비스 워커 파일 HTTP 200 검증
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);

    const swRes = await request.get('/sw.js');
    expect(swRes.ok()).toBe(true);

    // 파트너(2번)가 1등으로 이미 나갔고, 나(0번)가 마지막 카드 A를 내면 우리 팀 원투(+200) 달성!
    const oneTwoEndgameState = {
      version: 1,
      matchId: 'e2e-onetwo-test',
      difficulties: { 1: 'normal', 2: 'normal', 3: 'normal' },
      roundNumber: 1,
      scores: { our: 0, opp: 0 },
      phase: 'playing',
      pendingSixCards: { 0: [], 1: [], 2: [], 3: [] },
      hands: {
        0: [{ id: 'jade-14', suit: 'jade', rank: 14, special: null }],
        1: [{ id: 'star-5', suit: 'star', rank: 5, special: null }],
        2: [],
        3: [{ id: 'sword-10', suit: 'sword', rank: 10, special: null }],
      },
      grandTichuDecided: { 0: true, 1: true, 2: true, 3: true },
      tichuCalls: { 0: 'none', 1: 'none', 2: 'small', 3: 'none' },
      hasPlayedCard: { 0: true, 1: true, 2: true, 3: true },
      wonTricks: { 0: [], 1: [], 2: [], 3: [] },
      finishOrder: [2],
      currentTurn: 0,
      trick: { pile: [], currentCombo: null, lastPlayer: null, passedSeats: [], history: [] },
      activeWish: null,
      pendingWishSeat: null,
      pendingDragonGift: null,
      myReceivedExchange: null,
      exchangeMemory: {
        0: { givenTo: {}, receivedFrom: {} },
        1: { givenTo: {}, receivedFrom: {} },
        2: { givenTo: {}, receivedFrom: {} },
        3: { givenTo: {}, receivedFrom: {} },
      },
      playedCardsPublic: [],
      lastActionText: '내 선공 차례입니다.',
      lastRoundBreakdown: null,
      roundHistory: [],
      matchWinner: null,
      statsRecorded: false,
    };

    await page.addInitScript((saved) => {
      window.localStorage.setItem('solo-tichu:saved-game:v1', JSON.stringify(saved));
    }, oneTwoEndgameState);

    await page.goto('/');
    await page.getByRole('button', { name: '이어하기' }).click();

    // 마지막 카드 A 선택 후 내기 → 먼저 '라운드 종료 복기 화면'에서 마지막 플레이·등수·남은 패 공개 확인!
    await page.locator('[data-card-id="jade-14"]').click();
    await expect(page.getByTestId('combo-preview-ok')).toContainText('A 싱글');
    await page.getByTestId('play-btn').click();

    // 정산 모달이 바로 화면을 가리지 않고, 마지막 플레이와 남은 상대 패가 테이블 위에 그대로 표시되어야 함
    await expect(page.getByTestId('round-summary-modal')).toBeHidden();
    await expect(page.getByTestId('round-end-review-bar')).toBeVisible();
    await expect(page.getByTestId('table-combo')).toContainText('A 싱글');
    await expect(page.getByTestId('seat-rank-2')).toHaveText('1등');
    await expect(page.getByTestId('seat-rank-0')).toHaveText('2등');
    await expect(page.getByTestId('revealed-hand-1')).toBeVisible();
    await expect(page.getByTestId('revealed-hand-3')).toBeVisible();
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-round-end-review.png` });

    // 사용자가 '라운드 정산 보기' 클릭 → 정산 모달 오픈 + 순위 & 개인 점수 표시 확인!
    await page.getByTestId('open-round-summary-btn').click();
    await expect(page.getByTestId('round-summary-modal')).toBeVisible();
    await expect(page.getByTestId('round-summary-modal')).toContainText('원투(One-Two) 달성');
    await expect(page.getByTestId('round-summary-modal')).toContainText('파트너 스몰 ✓');
    await expect(page.getByTestId('round-rankings-section')).toBeVisible();
    await expect(page.getByTestId('summary-rank-row-2')).toContainText('1등');
    await expect(page.getByTestId('summary-rank-row-0')).toContainText('2등');
    await expect(page.getByTestId('score-our')).toHaveText('300');
    await page.screenshot({ path: `${SCREENSHOT_DIR}/e2e-round-summary-modal.png` });

    // '테이블 다시 보기' 클릭 시 복기 화면 복귀 → 다시 정산 모달 열기 검증
    await page.getByTestId('review-table-btn').click();
    await expect(page.getByTestId('round-summary-modal')).toBeHidden();
    await expect(page.getByTestId('round-end-review-bar')).toBeVisible();
    await page.getByTestId('open-round-summary-btn').click();
    await expect(page.getByTestId('round-summary-modal')).toBeVisible();

    // 다음 라운드 진입 → 2라운드 8장 선배분 확인
    await page.getByTestId('next-round-btn').click();
    await expect(page.getByTestId('grand-tichu-panel')).toBeVisible();
    await expect(page.getByTestId('grand-tichu-panel')).toContainText('ROUND 2');
    await expect(page.locator('[data-testid="player-hand"] .tichu-card')).toHaveCount(8);
  });

  test('참새 소원 강제 안내 + 용 트릭 양도 모달 + 오프라인(네트워크 차단) 동작 검증', async ({
    page,
    context,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    // 소원=8이 활성화되어 있고 내 손패에 8과 10이 있는 상태 주입
    const wishAndDragonState = {
      version: 1,
      matchId: 'e2e-wish-dragon-test',
      difficulties: { 1: 'normal', 2: 'normal', 3: 'normal' },
      roundNumber: 1,
      scores: { our: 200, opp: 150 },
      phase: 'playing',
      pendingSixCards: { 0: [], 1: [], 2: [], 3: [] },
      hands: {
        0: [
          { id: 'jade-8', suit: 'jade', rank: 8, special: null },
          { id: 'star-10', suit: 'star', rank: 10, special: null },
          { id: 'special-dragon', suit: null, rank: 16, special: 'dragon' },
        ],
        1: [
          { id: 'jade-3', suit: 'jade', rank: 3, special: null },
          { id: 'star-4', suit: 'star', rank: 4, special: null },
        ],
        2: [
          { id: 'sword-3', suit: 'sword', rank: 3, special: null },
          { id: 'pagoda-4', suit: 'pagoda', rank: 4, special: null },
        ],
        3: [
          { id: 'jade-2', suit: 'jade', rank: 2, special: null },
          { id: 'star-5', suit: 'star', rank: 5, special: null },
        ],
      },
      grandTichuDecided: { 0: true, 1: true, 2: true, 3: true },
      tichuCalls: { 0: 'none', 1: 'none', 2: 'none', 3: 'none' },
      hasPlayedCard: { 0: true, 1: true, 2: true, 3: true },
      wonTricks: { 0: [], 1: [], 2: [], 3: [] },
      finishOrder: [],
      currentTurn: 0,
      trick: {
        pile: [{ id: 'pagoda-6', suit: 'pagoda', rank: 6, special: null }],
        currentCombo: {
          type: 'single',
          cards: [{ id: 'pagoda-6', suit: 'pagoda', rank: 6, special: null }],
          mainRank: 6,
          length: 1,
          isBomb: false,
          phoenixAsRank: null,
        },
        lastPlayer: 3,
        passedSeats: [],
        history: [
          {
            seat: 3,
            combo: {
              type: 'single',
              cards: [{ id: 'pagoda-6', suit: 'pagoda', rank: 6, special: null }],
              mainRank: 6,
              length: 1,
              isBomb: false,
              phoenixAsRank: null,
            },
          },
        ],
      },
      activeWish: 8,
      pendingWishSeat: null,
      pendingDragonGift: null,
      myReceivedExchange: null,
      exchangeMemory: {
        0: { givenTo: {}, receivedFrom: {} },
        1: { givenTo: {}, receivedFrom: {} },
        2: { givenTo: {}, receivedFrom: {} },
        3: { givenTo: {}, receivedFrom: {} },
      },
      playedCardsPublic: [],
      lastActionText: '왼쪽 상대: 6 싱글 — 소원: 8!',
      lastRoundBreakdown: null,
      roundHistory: [],
      matchWinner: null,
      statsRecorded: false,
    };

    await page.addInitScript((saved) => {
      window.localStorage.setItem('solo-tichu:saved-game:v1', JSON.stringify(saved));
    }, wishAndDragonState);

    await page.goto('/');
    // 1) 최초 1회 접속 시 PWA 서비스 워커가 모든 앱 코드·일러스트를 캐싱할 때까지 대기
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // 2) 완전 오프라인(비행기 모드) 전환 후 페이지 새로고침까지 캐시만으로 정상 구동 검증!
    await context.setOffline(true);
    await page.reload();

    await page.getByRole('button', { name: '이어하기' }).click();

    // 소원 강제 안내 및 패스 차단 검증
    await expect(page.getByTestId('turn-status-hint')).toContainText('소원(8)을 반드시 내야 합니다');
    await expect(page.getByTestId('pass-btn')).toBeDisabled();

    // 10을 선택하면 소원 미충족 에러 안내 및 내기 차단
    await page.locator('[data-card-id="star-10"]').click();
    await expect(page.getByTestId('combo-preview-err')).toContainText('참새 소원(8)');
    await expect(page.getByTestId('play-btn')).toBeDisabled();

    // 10 해제 후 8 선택 → 소원 충족 및 플레이 성공!
    await page.locator('[data-card-id="star-10"]').click();
    await page.locator('[data-card-id="jade-8"]').click();
    await expect(page.getByTestId('play-btn')).toBeEnabled();
    await page.getByTestId('play-btn').click();

    // 소원 배지가 사라졌는지 확인
    await expect(page.getByTestId('active-wish-badge')).toHaveCount(0);

    // AI들(최대 5 이하 패만 보유)이 전원 패스해 내 선공으로 돌아옴 → 용 플레이 → 용 양도 모달 확인!
    await expect(page.getByTestId('turn-status-hint')).toContainText('내 선공 차례', {
      timeout: 9000,
    });
    await page.locator('[data-card-id="special-dragon"]').click();
    await page.getByTestId('play-btn').click();

    // AI 전원 패스 후 용 트릭 양도 모달 노출 검증
    await expect(page.getByRole('heading', { name: '용(Dragon) 트릭 양도' })).toBeVisible({
      timeout: 9000,
    });
    await page.getByTestId('dragon-gift-3').click();
    await expect(page.getByRole('heading', { name: '용(Dragon) 트릭 양도' })).toBeHidden();

    await context.setOffline(false);
    expect(errors).toHaveLength(0);
  });
});
