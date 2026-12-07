import { SymbolView, type SymbolViewProps } from "expo-symbols";

const symbols = {
  leaf: { ios: "leaf", android: "eco", web: "eco" },
  recycle: { ios: "arrow.3.trianglepath", android: "recycling", web: "recycling" },
  recovery: { ios: "arrow.triangle.2.circlepath", android: "autorenew", web: "autorenew" },
  trash: { ios: "trash", android: "delete", web: "delete" },
  warning: { ios: "exclamationmark.triangle", android: "warning", web: "warning" },
  search: { ios: "magnifyingglass", android: "search", web: "search" },
  bulb: { ios: "lightbulb", android: "lightbulb", web: "lightbulb" },
  guide: { ios: "book", android: "menu_book", web: "menu_book" },
  schedule: { ios: "calendar", android: "calendar_month", web: "calendar_month" },
  chevronDown: { ios: "chevron.down", android: "expand_more", web: "expand_more" },
  person: { ios: "person.crop.circle", android: "account_circle", web: "account_circle" },
  camera: { ios: "camera", android: "photo_camera", web: "photo_camera" },
  security: { ios: "lock.shield", android: "shield_lock", web: "shield_lock" },
  appearance: { ios: "circle.lefthalf.filled", android: "contrast", web: "contrast" },
  notifications: { ios: "bell", android: "notifications", web: "notifications" },
  forms: { ios: "doc.text", android: "description", web: "description" },
  history: { ios: "clock.arrow.circlepath", android: "history", web: "history" },
  privacy: { ios: "hand.raised", android: "privacy_tip", web: "privacy_tip" },
  terms: { ios: "doc.plaintext", android: "article", web: "article" },
  contact: { ios: "phone", android: "call", web: "call" },
  signOut: { ios: "rectangle.portrait.and.arrow.right", android: "logout", web: "logout" },
  back: { ios: "arrow.left", android: "arrow_back", web: "arrow_back" },
  chevron: { ios: "chevron.right", android: "chevron_right", web: "chevron_right" },
  close: { ios: "xmark", android: "close", web: "close" },
} satisfies Record<string, SymbolViewProps["name"]>;

export type ProfileIconName = keyof typeof symbols;
export function ProfileIcon({
  name,
  color,
  size = 22,
}: {
  name: ProfileIconName;
  color: string;
  size?: number;
}) {
  return (
    <SymbolView
      name={symbols[name]}
      tintColor={color}
      size={size}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
