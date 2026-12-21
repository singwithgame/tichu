import { CheckCircle2, Download, Share, Smartphone } from 'lucide-react';
import { ModalDialog } from './ModalDialog';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface InstallModalProps {
  open: boolean;
  isStandalone: boolean;
  canDirectInstall: boolean;
  onDirectInstall: () => void;
  onClose: () => void;
}

/** 스마트폰 및 PC 홈 화면에 오프라인 앱(PWA)으로 설치하는 안내 모달 */
export function InstallModal({
  open,
  isStandalone,
  canDirectInstall,
  onDirectInstall,
  onClose,
}: InstallModalProps) {
  return (
    <ModalDialog
      open={open}
      title="앱 설치 안내"
      dismissible
      onClose={onClose}
      maxWidth="sm"
    >
      {isStandalone ? (
        <div className="install-installed">
          <CheckCircle2 size={22} />
          <div>
            <strong>이미 앱으로 설치되어 실행 중입니다.</strong>
            <p>인터넷 연결이 꺼진 상태에서도 그대로 플레이할 수 있습니다.</p>
          </div>
        </div>
      ) : (
        <>
          <p className="modal-lead">
            홈 화면에 추가해 두면 전체 화면 앱처럼 실행되며, 한 번 열린 뒤에는 오프라인에서도 플레이할 수 있습니다.
          </p>

          {canDirectInstall && (
            <button
              type="button"
              className="btn btn--primary btn--full"
              onClick={onDirectInstall}
            >
              <Download size={16} />
              <span>이 기기에 바로 설치하기</span>
            </button>
          )}

          <div className="install-guide-list">
            <div className="install-guide-card">
              <div className="install-guide-card__head">
                <Smartphone size={16} />
                <strong>Android (Chrome · 삼성 인터넷)</strong>
              </div>
              <ol>
                <li>브라우저 우측 상단 메뉴(<strong>⋮</strong>)를 누릅니다.</li>
                <li><strong>앱 설치</strong> 또는 <strong>홈 화면에 추가</strong>를 선택합니다.</li>
              </ol>
            </div>

            <div className="install-guide-card">
              <div className="install-guide-card__head">
                <Share size={16} />
                <strong>iPhone · iPad (Safari)</strong>
              </div>
              <ol>
                <li>Safari 하단의 <strong>공유 버튼(□↑)</strong>을 누릅니다.</li>
                <li>메뉴를 내려 <strong>홈 화면에 추가</strong> → <strong>추가</strong>를 누릅니다.</li>
              </ol>
            </div>
          </div>
        </>
      )}

      <div className="dialog-footer">
        <button type="button" className="btn btn--secondary btn--sm" onClick={onClose}>
          닫기
        </button>
      </div>
    </ModalDialog>
  );
}
