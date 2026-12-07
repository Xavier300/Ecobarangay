import { useEffect, useRef } from "react";
import { consumeNotificationsScreenRequest, subscribeNotificationsScreen } from "./navigation";
import type { Notice, NoticeTarget } from "../shared/notifications";
export function usePushNoticeNavigation(
  open: (target: NoticeTarget) => Promise<boolean>,
  showAlerts: () => void,
  notices: Notice[],
  markRead: (ids: string[]) => void,
) {
  const latest = useRef({ open, showAlerts, notices, markRead });
  latest.current = { open, showAlerts, notices, markRead };
  useEffect(() => {
    const handle = () => {
      const request = consumeNotificationsScreenRequest();
      if (!request) return;
      latest.current.showAlerts();
      if (request.target) {
        const target = request.target;
        void latest.current.open(target).then((success) => {
          if (!success) return;
          const matching = latest.current.notices.find(
            (item) =>
              item.destination.type === target.type &&
              item.destination.recordId === target.recordId &&
              (!target.noticeId || target.noticeId === item.id),
          );
          if (matching) latest.current.markRead([matching.id]);
        });
      }
    };
    const unsubscribe = subscribeNotificationsScreen(handle);
    handle();
    return unsubscribe;
  }, []);
}
